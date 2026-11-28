// End-to-end: a real survey store (PocketBase) on a throwaway folder, then the FRD-02 acceptance
// criteria through the public survey API. Needs scripts/get-pocketbase.ps1 first. Run: npm run test:e2e
const test = require("node:test");
const assert = require("node:assert/strict");
const { spawn, execFileSync } = require("node:child_process");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), crypto = require("node:crypto");

const ROOT = path.join(__dirname, "..");
const WIN = process.platform === "win32";
const PB_BIN = path.join(ROOT, "bin", WIN ? "pocketbase.exe" : "pocketbase");
const PORT = 8102, PB = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let proc, tmp, token;
async function call(method, p, body, headers) {
  const res = await fetch(PB + p, { method, headers: { "Content-Type": "application/json", ...(headers || {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}
const adm = (method, p, body) => call(method, p, body, { Authorization: token });
const byToken = async (t) => (await adm("GET", `/api/collections/responses/records?filter=${encodeURIComponent(`token = '${t}'`)}`)).body.items[0];

async function start(source = "ad") { return (await call("POST", "/api/survey/start", { source })).body.token; }
async function answer(t, qid, value) { return call("POST", "/api/survey/answer", { token: t, data: { [qid]: value } }); }
async function answerAll(t, pairs) { let r; for (const [k, v] of pairs) r = await answer(t, k, v); return r; }

const REPAIR = [["q1_need", "AC not cooling"], ["q2_urgency", "Today"], ["q3_ownership", "Own"], ["q4_zip", "48202"],
  ["q5_home", "Single-family"], ["q6_age", "Over 15 years"], ["q7_system", "Gas furnace + AC"], ["q8_symptom", "Not turning on"]];

test.before(async () => {
  assert.ok(fs.existsSync(PB_BIN), "PocketBase missing: run scripts/get-pocketbase.ps1");
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "survey-e2e-"));
  const dirs = ["--dir", path.join(tmp, "pb"), "--hooksDir", path.join(ROOT, "pb_hooks"), "--migrationsDir", path.join(ROOT, "pb_migrations")];
  const pw = crypto.randomBytes(18).toString("base64url");
  execFileSync(PB_BIN, ["migrate", "up", ...dirs], { stdio: "ignore" });
  execFileSync(PB_BIN, ["superuser", "upsert", "e2e@example.test", pw, ...dirs], { stdio: "ignore" });
  proc = spawn(PB_BIN, ["serve", ...dirs, "--publicDir", path.join(ROOT, "pb_public"), "--http", `127.0.0.1:${PORT}`], { stdio: "ignore" });
  for (let i = 0; i < 60; i++) {
    try { const r = await call("POST", "/api/collections/_superusers/auth-with-password", { identity: "e2e@example.test", password: pw }); if (r.status === 200) { token = r.body.token; break; } } catch (_) {}
    await sleep(250);
  }
  assert.ok(token, "survey store did not start");
});

test.after(() => {
  try { if (WIN) execFileSync("taskkill", ["/pid", String(proc.pid), "/T", "/F"], { stdio: "ignore" }); else proc.kill(); } catch (_) {}
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
});

test("seed data and closed collections (FR-15)", async () => {
  const r = await adm("GET", "/api/collections/responses/records?perPage=1");
  assert.ok(r.body.totalItems >= 100 && r.body.totalItems <= 140, String(r.body.totalItems));
  for (const col of ["responses", "service_area", "scoring", "settings"]) {
    assert.notEqual((await call("GET", `/api/collections/${col}/records`)).status, 200, col);
  }
  const page = await fetch(PB + "/");
  assert.equal(page.status, 200);
  assert.match(await page.text(), /formbricks-surveys\/index\.umd\.js/);
});

test("AC-01: owner, in area, AC repair today completes all 9 steps -> qualified, Hot, scored by the server", async () => {
  const t = await start();
  const last = await answerAll(t, REPAIR);
  assert.equal(last.status, 200); assert.equal(last.body.stop, null); assert.equal(last.body.area, "Detroit (New Center)");
  const c = await call("POST", "/api/survey/contact", { token: t, name: "Maria Rodriguez", phone: "(313) 555-0170", sms_consent: true });
  assert.equal(c.status, 200);
  assert.equal(c.body.result.outcome, "qualified");
  assert.equal(c.body.result.first_name, "Maria");
  assert.ok(c.body.result.booking_url);
  assert.equal(c.body.result.score, undefined, "BR-07: the homeowner never gets the score");
  assert.equal(c.body.result.tier, undefined);
  const rec = await byToken(t);
  assert.equal(rec.outcome, "qualified"); assert.equal(rec.score, 95); assert.equal(rec.tier, "hot");
  assert.equal(rec.answered_count, 9); assert.equal(rec.last_question, "q9_contact");
  assert.equal(rec.phone, "+13135550170"); assert.equal(rec.source, "ad"); assert.ok(rec.finished_at);
  assert.equal((await answer(t, "q2_urgency", "This week")).status, 409, "a finished response can't be changed");
});

test("AC-02: new system is scored on the budget question 8", async () => {
  const t = await start();
  await answerAll(t, [["q1_need", "New system"], ["q2_urgency", "This week"], ["q3_ownership", "Own"], ["q4_zip", "48207"],
    ["q5_home", "Townhouse"], ["q6_age", "10–15 years"], ["q7_system", "Heat pump"], ["q8_budget", "Over $15k"]]);
  const c = await call("POST", "/api/survey/contact", { token: t, name: "James Turner", phone: "3135550171" });
  assert.equal(c.status, 200);
  const rec = await byToken(t);
  assert.equal(rec.score, 85);
  assert.equal(rec.score_breakdown[4].question, "q8_budget");
});

test("AC-03: renter asking for a new system is stopped after question 3; nothing more accepted", async () => {
  const t = await start();
  const r = await answerAll(t, [["q1_need", "New system"], ["q2_urgency", "Today"], ["q3_ownership", "Rent"]]);
  assert.equal(r.body.stop.outcome, "not_fit_renter");
  assert.equal(r.body.stop.booking_url, undefined);
  assert.equal((await answer(t, "q4_zip", "48202")).status, 409);
  assert.equal((await call("POST", "/api/survey/contact", { token: t, name: "Sam Okafor", phone: "3135550172" })).status, 409);
  const rec = await byToken(t);
  assert.equal(rec.outcome, "not_fit_renter"); assert.equal(rec.phone, ""); assert.equal(rec.handoff_status, "");
});

test("AC-03b: renter asking for a repair continues, flagged for landlord approval", async () => {
  const t = await start();
  const r = await answerAll(t, [["q1_need", "No heat"], ["q2_urgency", "Today"], ["q3_ownership", "Rent"]]);
  assert.equal(r.body.stop, null);
  assert.deepEqual((await byToken(t)).flags, ["landlord_approval"]);
});

test("AC-04: a ZIP outside the service area is stopped after question 4", async () => {
  assert.deepEqual((await call("GET", "/api/survey/zip/49503")).body, { in_area: false, area: "" });
  assert.equal((await call("GET", "/api/survey/zip/4950")).status, 400);
  const t = await start();
  const r = await answerAll(t, [["q1_need", "No heat"], ["q2_urgency", "Today"], ["q3_ownership", "Own"], ["q4_zip", "49503"]]);
  assert.equal(r.body.stop.outcome, "not_fit_area");
  const rec = await byToken(t);
  assert.equal(rec.outcome, "not_fit_area"); assert.equal(rec.zip, "49503"); assert.equal(rec.last_question, "q4_zip");
});

test("AC-05: someone who stops at question 6 is a partial response with 5 steps answered", async () => {
  const t = await start("website");
  await answerAll(t, REPAIR.slice(0, 5));
  const rec = await byToken(t);
  assert.equal(rec.outcome, "in_progress"); assert.equal(rec.answered_count, 5); assert.equal(rec.last_question, "q5_home");
  assert.equal(rec.finished_at, ""); assert.equal(rec.source, "website");
});

test("AC-06: a score sent from the browser is ignored", async () => {
  const t = await start();
  assert.equal((await answer(t, "score", "100")).status, 400);
  assert.equal((await call("POST", "/api/survey/answer", { token: t, data: { q1_need: "No heat", score: 100 } })).status, 400);
  assert.equal((await answer(t, "q1_need", "Emergency VIP")).status, 400);
  await answerAll(t, REPAIR);
  await call("POST", "/api/survey/contact", { token: t, name: "Ivy Chen", phone: "3135550173", score: 3, tier: "cold", outcome: "cold" });
  const rec = await byToken(t);
  assert.equal(rec.score, 95); assert.equal(rec.tier, "hot"); assert.equal(rec.outcome, "qualified");
});

test("contact step: earlier answers required, details checked", async () => {
  const t = await start();
  await answer(t, "q1_need", "No heat");
  const early = await call("POST", "/api/survey/contact", { token: t, name: "Leo Brooks", phone: "3135550174" });
  assert.equal(early.status, 400); assert.ok(early.body.missing.includes("q8"));
  await answerAll(t, REPAIR.slice(1).concat([["q1_need", "No heat"]]));
  const bad = await call("POST", "/api/survey/contact", { token: t, name: "", phone: "12", email: "x" });
  assert.equal(bad.status, 400); assert.deepEqual(Object.keys(bad.body.errors).sort(), ["email", "name", "phone"]);
  assert.equal((await call("POST", "/api/survey/contact", { token: "x".repeat(32), name: "Leo Brooks", phone: "3135550174" })).status, 404);
  assert.equal((await call("POST", "/api/survey/answer", { token: "short", data: { q1_need: "No heat" } })).status, 400);
});

test("FR-13: the owner's scoring changes apply to new responses", async () => {
  const rows = (await adm("GET", `/api/collections/scoring/records?filter=${encodeURIComponent("question = 'q2_urgency' && answer = 'Today'")}`)).body.items;
  await adm("PATCH", `/api/collections/scoring/records/${rows[0].id}`, { points: 0 });
  const t = await start();
  await answerAll(t, REPAIR);
  await call("POST", "/api/survey/contact", { token: t, name: "Nora Fischer", phone: "3135550175" });
  assert.equal((await byToken(t)).score, 65);
  await adm("PATCH", `/api/collections/scoring/records/${rows[0].id}`, { points: 30 });
});
