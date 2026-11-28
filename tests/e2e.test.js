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
const STUB_PORT = 8103;
const SECRET = crypto.randomBytes(24).toString("hex");
const http = require("node:http");
// Stands in for project 01's survey webhook: records what it gets; answers with stubStatus.
const received = [], links = [];
let stubStatus = 200, linkStatus = 200;
const BOOKING_SECRET = crypto.randomBytes(24).toString("hex");
// Also stands in for project 03's booking-link route.
const stub = http.createServer((req, res) => {
  let data = "";
  req.on("data", (c) => (data += c));
  req.on("end", () => {
    if (req.url === "/api/booking/links") {
      links.push({ secret: req.headers["x-booking-secret"], body: JSON.parse(data || "{}") });
      res.writeHead(linkStatus, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ link_id: "L".repeat(24), url: "http://booking.test/book.html?l=" + "L".repeat(24) }));
    }
    received.push({ secret: req.headers["x-webhook-secret"], body: JSON.parse(data || "{}") }); res.writeHead(stubStatus); res.end("{}");
  });
});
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
  const pw = "p" + crypto.randomBytes(18).toString("base64url"); // never starts with "-" (read as a flag)
  execFileSync(PB_BIN, ["migrate", "up", ...dirs], { stdio: "ignore" });
  execFileSync(PB_BIN, ["superuser", "upsert", "e2e@example.test", pw, ...dirs], { stdio: "ignore" });
  await new Promise((r) => stub.listen(STUB_PORT, "127.0.0.1", r));
  proc = spawn(PB_BIN, ["serve", ...dirs, "--publicDir", path.join(ROOT, "pb_public"), "--http", `127.0.0.1:${PORT}`],
    { stdio: "ignore", env: { ...process.env, HANDOFF_SECRET: SECRET, BOOKING_API: `http://127.0.0.1:${STUB_PORT}`, BOOKING_SECRET } });
  for (let i = 0; i < 60; i++) {
    try { const r = await call("POST", "/api/collections/_superusers/auth-with-password", { identity: "e2e@example.test", password: pw }); if (r.status === 200) { token = r.body.token; break; } } catch (_) {}
    await sleep(250);
  }
  assert.ok(token, "survey store did not start");
  const st = (await adm("GET", "/api/collections/settings/records")).body.items[0];
  await adm("PATCH", `/api/collections/settings/records/${st.id}`, { handoff_url: `http://127.0.0.1:${STUB_PORT}/webhook/lead/survey` });
  // The migration turns PocketBase's rate limiter on (checked here). The tests fire hundreds of requests from one
  // address in a few seconds, so it's switched off on this throwaway server only.
  const rl = (await adm("GET", "/api/settings")).body.rateLimits;
  assert.ok(rl.enabled && rl.rules.some((r) => r.label === "/api/survey/" && r.maxRequests === 300), "rate limits set by the migration");
  await adm("PATCH", "/api/settings", { rateLimits: { enabled: false, rules: rl.rules } });
});

test.after(() => {
  try { if (WIN) execFileSync("taskkill", ["/pid", String(proc.pid), "/T", "/F"], { stdio: "ignore" }); else proc.kill(); } catch (_) {}
  stub.close();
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

// ---- M3: routing and hand-off (FR-08, FR-09, AC-07) ----
async function complete(pairs, name, phone, extra) {
  const t = await start();
  await answerAll(t, pairs);
  const c = await call("POST", "/api/survey/contact", Object.assign({ token: t, name, phone, sms_consent: true }, extra || {}));
  return { t, c };
}
const COLD = [["q1_need", "Tune-up or maintenance"], ["q2_urgency", "Just planning"], ["q3_ownership", "Rent"], ["q4_zip", "48201"],
  ["q5_home", "Condo or apartment"], ["q6_age", "Under 5 years"], ["q7_system", "Electric"], ["q8_symptom", "Other"]];

test("AC-07: a qualified lead is handed to project 01 for the instant text; a Cold one for follow-ups only", async () => {
  received.length = 0;
  const hot = await complete(REPAIR, "Grace Lee", "3135550176");
  assert.equal(received.length, 1);
  const h = received[0];
  assert.equal(h.secret, SECRET);
  assert.equal(h.body.source, "survey"); assert.equal(h.body.route, "instant");
  assert.equal(h.body.phone, "+13135550176"); assert.equal(h.body.service, "AC repair"); assert.equal(h.body.sms_consent, true);
  assert.match(h.body.note, /score 95 \(Hot\)/);
  const rec = await byToken(hot.t);
  assert.equal(h.body.external_ref, "survey:" + rec.id);
  assert.equal(rec.handoff_status, "sent"); assert.ok(rec.handed_off_at); assert.equal(rec.handoff_attempts, 1);

  const cold = await complete(COLD, "Sam Okafor", "3135550177");
  assert.equal(cold.c.body.result.outcome, "cold");
  assert.equal(cold.c.body.result.booking_url, undefined, "BR-04: no booking push for Cold");
  assert.equal(received[1].body.route, "nurture");
  assert.match(received[1].body.note, /landlord approval/);
});

test("not-a-fit leads are never handed off (BR-05)", async () => {
  received.length = 0;
  const t = await start();
  await answerAll(t, [["q1_need", "New system"], ["q2_urgency", "Today"], ["q3_ownership", "Rent"]]);
  assert.equal(received.length, 0);
  assert.equal((await byToken(t)).handoff_status, "");
});

test("a failed hand-off doesn't block the homeowner and is retried", async () => {
  received.length = 0; stubStatus = 500;
  const r = await complete(REPAIR, "Omar Haddad", "3135550178");
  assert.equal(r.c.status, 200); assert.equal(r.c.body.result.outcome, "qualified");
  let rec = await byToken(r.t);
  assert.equal(rec.handoff_status, "failed"); assert.equal(rec.handoff_error, "HTTP 500"); assert.equal(rec.handoff_attempts, 1);
  assert.equal((await call("POST", "/api/survey/admin/handoff-retry", {})).status, 401, "retry route is owner only");
  stubStatus = 200;
  const retry = await adm("POST", "/api/survey/admin/handoff-retry", {});
  assert.ok(retry.body.sent >= 1);
  rec = await byToken(r.t);
  assert.equal(rec.handoff_status, "sent"); assert.equal(rec.handoff_attempts, 2);
});

test("hand-off switched off in settings: nothing is sent", async () => {
  const st = (await adm("GET", "/api/collections/settings/records")).body.items[0];
  await adm("PATCH", `/api/collections/settings/records/${st.id}`, { handoff_enabled: false });
  received.length = 0;
  const r = await complete(REPAIR, "Lucy Bennett", "3135550179");
  assert.equal(received.length, 0);
  assert.equal((await byToken(r.t)).handoff_status, "off");
  await adm("PATCH", `/api/collections/settings/records/${st.id}`, { handoff_enabled: true });
});

test("FR-09: the booking page gets the first name for a qualified response only", async () => {
  const q = await complete(REPAIR, "Daniel Kim", "3135550183");
  const b = await call("GET", `/api/survey/booking/${q.t}`);
  assert.equal(b.status, 200); assert.equal(b.body.first_name, "Daniel"); assert.equal(b.body.need, "AC not cooling");
  assert.equal(b.body.phone, undefined); assert.equal(b.body.score, undefined);
  const nf = await start();
  await answerAll(nf, [["q1_need", "No heat"], ["q2_urgency", "Today"], ["q3_ownership", "Own"], ["q4_zip", "49503"]]);
  assert.equal((await call("GET", `/api/survey/booking/${nf}`)).status, 404);
  assert.equal((await call("GET", "/api/survey/booking/nope")).status, 400);
  const page = await fetch(PB + "/book.html");
  assert.equal(page.status, 200);
});

// ---- M4: owner pages (FR-10 to FR-14, AC-08) ----
test("owner routes need a sign-in; status never reveals the secret", async () => {
  for (const pth of ["/api/survey/admin/insights?days=30", "/api/survey/admin/status"]) assert.equal((await call("GET", pth)).status, 401, pth);
  const st = await adm("GET", "/api/survey/admin/status");
  assert.equal(st.status, 200);
  assert.deepEqual(Object.keys(st.body).sort(), ["handoff_failed", "handoff_secret_set"]);
  assert.equal(st.body.handoff_secret_set, true);
  assert.ok(!JSON.stringify(st.body).includes(SECRET));
});

test("AC-08: insights numbers match a hand count of the stored responses", async () => {
  for (const days of [7, 30, 90]) {
    const s = (await adm("GET", `/api/survey/admin/insights?days=${days}`)).body;
    const from = s.from.replace("T", " ");
    const all = (await adm("GET", `/api/collections/responses/records?perPage=500&filter=${encodeURIComponent(`started_at >= '${from}'`)}`)).body.items;
    const count = (f) => all.filter(f).length;
    assert.equal(s.started, all.length, `started ${days}`);
    assert.equal(s.qualified, count((x) => x.outcome === "qualified"));
    assert.equal(s.hot, count((x) => x.outcome === "qualified" && x.tier === "hot"));
    assert.equal(s.completed, count((x) => x.outcome === "qualified" || x.outcome === "cold"));
    assert.equal(s.not_fit_renter, count((x) => x.outcome === "not_fit_renter"));
    assert.equal(s.not_fit_area, count((x) => x.outcome === "not_fit_area"));
    assert.equal(s.stopped, count((x) => x.outcome === "in_progress" || x.outcome === "abandoned"));
    for (const f of s.funnel) {
      assert.equal(f.answered, count((x) => x.answered_count >= f.step), `answered step ${f.step} (${days} days)`);
      assert.equal(f.dropped, count((x) => (x.outcome === "in_progress" || x.outcome === "abandoned") && x.answered_count === f.step - 1), `dropped step ${f.step}`);
    }
    const d = all.filter((x) => x.outcome === "qualified" || x.outcome === "cold").map((x) => x.duration_s).sort((a, b) => a - b);
    const m = d.length ? (d.length % 2 ? d[(d.length - 1) / 2] : (d[d.length / 2 - 1] + d[d.length / 2]) / 2) : null;
    assert.equal(s.median_s, m);
  }
});

test("FR-12: a ZIP added to the service area is accepted straight away; a switched-off one is not", async () => {
  assert.equal((await call("GET", "/api/survey/zip/48226")).body.in_area, false);
  const z = await adm("POST", "/api/collections/service_area/records", { zip: "48226", area: "Detroit (Downtown)", active: true });
  assert.equal(z.status, 200);
  assert.deepEqual((await call("GET", "/api/survey/zip/48226")).body, { in_area: true, area: "Detroit (Downtown)" });
  assert.equal((await adm("POST", "/api/collections/service_area/records", { zip: "48226", area: "Again", active: true })).status, 400, "no duplicate ZIPs");
  assert.equal((await adm("POST", "/api/collections/service_area/records", { zip: "4822", area: "Bad", active: true })).status, 400, "5 digits only");
  await adm("PATCH", `/api/collections/service_area/records/${z.body.id}`, { active: false });
  assert.equal((await call("GET", "/api/survey/zip/48226")).body.in_area, false);
});

test("FR-13/FR-14: tier cut-offs and ending wording from settings are used", async () => {
  const st = (await adm("GET", "/api/collections/settings/records")).body.items[0];
  await adm("PATCH", `/api/collections/settings/records/${st.id}`, { hot_min: 99, warm_min: 96, txt_cold: "Thanks {name}, we'll call from {business_phone}." });
  const r = await complete(REPAIR, "Ella Novak", "3135550184");
  assert.equal(r.c.body.result.outcome, "cold");
  assert.equal(r.c.body.result.text, "Thanks Ella, we'll call from (313) 555-0100.");
  assert.equal((await byToken(r.t)).tier, "cold");
  await adm("PATCH", `/api/collections/settings/records/${st.id}`, { hot_min: 70, warm_min: 40, txt_cold: st.txt_cold });
});

// ---- M5: code-review fixes ----
test("R1: two simultaneous contact submits score and hand off once", async () => {
  received.length = 0;
  const t = await start();
  await answerAll(t, REPAIR);
  const body = { token: t, name: "Zara Ali", phone: "3135550185", sms_consent: true };
  const [a, b] = await Promise.all([call("POST", "/api/survey/contact", body), call("POST", "/api/survey/contact", body)]);
  assert.deepEqual([a.status, b.status].sort(), [200, 409]);
  assert.equal(received.length, 1, "handed off once");
});

test("R2: a bot that fills the hidden field sees success but is never handed off", async () => {
  received.length = 0;
  const r = await complete(REPAIR, "Bot McBot", "3135550186", { company: "Acme" });
  assert.equal(r.c.status, 200); assert.equal(r.c.body.result.outcome, "qualified");
  assert.equal(received.length, 0);
  const rec = await byToken(r.t);
  assert.equal(rec.handoff_status, "skipped"); assert.match(rec.handoff_error, /honeypot/);
});

// ---- Project 03 link (FRD-03 FR-05, D-5) ----
test("Pick a time: a qualified lead gets project 03's booking link with the answers; Cold gets none; fallback if 03 is down", async () => {
  links.length = 0; linkStatus = 200;
  const q = await complete(REPAIR, "Hannah Price", "3135550187");
  assert.equal(q.c.body.result.booking_url, "http://booking.test/book.html?l=" + "L".repeat(24));
  assert.equal(links.length, 1);
  const l = links[0];
  assert.equal(l.secret, BOOKING_SECRET);
  const rec = await byToken(q.t);
  assert.deepEqual([l.body.source, l.body.name, l.body.phone, l.body.need, l.body.tier, l.body.score, l.body.external_ref],
    ["survey", "Hannah Price", "+13135550187", "AC repair", "hot", 95, "survey:" + rec.id]);
  assert.equal(l.body.summary, "AC not cooling · today · 48202");
  assert.equal(l.body.answers.q8_symptom, "Not turning on");

  links.length = 0;
  const cold = await complete(COLD, "Kofi Asante", "3135550188");
  assert.equal(cold.c.body.result.booking_url, undefined); assert.equal(links.length, 0, "BR-04: no booking push for Cold");

  linkStatus = 500;
  const down = await complete(REPAIR, "Owen Clarke", "3135550189");
  assert.match(down.c.body.result.booking_url, /^\/book\.html\?r=[A-Za-z0-9]{32}$/, "falls back to the demo booking page");
  linkStatus = 200;
});
