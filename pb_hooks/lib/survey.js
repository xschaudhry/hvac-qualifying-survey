// Survey store logic. Plain functions (app, input) -> { code, body } so the route file stays thin.
// Answers are saved as they arrive (partial responses, FR-04). The server alone decides
// not-a-fit stops (BR-02, BR-03) and the score (FR-06): nothing the browser sends about either is used.
const R = require(`${__hooks}/lib/rules.js`);
const D = require(`${__hooks}/lib/definition.js`);
const H = require(`${__hooks}/lib/handoff.js`);
const BL = require(`${__hooks}/lib/bookinglink.js`);

const TOKEN = /^[A-Za-z0-9]{32}$/;
const SOURCES = ["ad", "website", "text", "other"];
// Extra keys the Formbricks engine sends next to an answer (text questions send their input type).
const ENGINE_META = ["inputType"];

function getSettings(app) {
  return app.findFirstRecordByFilter("settings", "id != ''");
}

function publicConfig(app) {
  const s = getSettings(app);
  return { code: 200, body: { business_name: s.getString("business_name"), business_phone: s.getString("business_phone") } };
}

function definition() {
  return { code: 200, body: { survey: D.survey(), steps: D.STEPS } };
}

function zipInfo(app, zip) {
  try {
    const r = app.findFirstRecordByFilter("service_area", "zip = {:z} && active = true", { z: zip });
    return { in_area: true, area: r.getString("area") };
  } catch (_) {
    return { in_area: false, area: "" };
  }
}

function zipCheck(app, zip) {
  if (!/^[0-9]{5}$/.test(String(zip || ""))) return { code: 400, body: { message: "Enter a 5-digit ZIP code." } };
  return { code: 200, body: zipInfo(app, zip) };
}

// Scoring points and tier cut-offs as the owner has set them (FR-13).
function loadScoring(app) {
  const points = {};
  for (const r of app.findRecordsByFilter("scoring", "id != ''", "", 500, 0)) {
    const q = r.getString("question");
    if (!points[q]) points[q] = {};
    points[q][r.getString("answer")] = r.getInt("points");
  }
  const s = getSettings(app);
  return { points, cutoffs: { hot: s.getInt("hot_min") || R.DEFAULT_CUTOFFS.hot, warm: s.getInt("warm_min") || R.DEFAULT_CUTOFFS.warm } };
}

function start(app, body) {
  const source = SOURCES.indexOf(String((body && body.source) || "")) >= 0 ? body.source : "other";
  const r = new Record(app.findCollectionByNameOrId("responses"));
  const token = $security.randomString(32);
  r.load({ token, started_at: new Date().toISOString(), outcome: "in_progress", answers: {}, answered_count: 0, source, flags: [] });
  app.save(r);
  return { code: 200, body: { token } };
}

function readAnswers(rec) {
  // JSON fields come back from PocketBase as raw bytes: read them as a string and parse.
  let a = {};
  try { a = JSON.parse(rec.getString("answers") || "{}") || {}; } catch (_) { a = {}; }
  return typeof a === "object" && !Array.isArray(a) ? a : {};
}

// Which of the nine steps are answered (drop-off funnel). Step 8 counts only for the matching variant.
function stepsAnswered(a, contactGiven) {
  const done = [];
  for (const st of D.STEPS) {
    if (st.key === "q8") { if (a[R.q8Key(a)] !== undefined) done.push("q8"); }
    else if (st.key === "q9_contact") { if (contactGiven) done.push("q9_contact"); }
    else if (a[st.key] !== undefined) done.push(st.key);
  }
  return done;
}

function finish(rec, outcome) {
  rec.set("outcome", outcome);
  rec.set("finished_at", new Date().toISOString());
  const started = rec.getDateTime("started_at").unix();
  rec.set("duration_s", Math.max(0, Math.min(86400, Math.round(Date.now() / 1000 - started))));
}

function findOpen(app, token) {
  if (!TOKEN.test(String(token || ""))) return { err: { code: 400, body: { message: "bad token" } } };
  let rec;
  try { rec = app.findFirstRecordByFilter("responses", "token = {:t}", { t: token }); }
  catch (_) { return { err: { code: 404, body: { message: "unknown response" } } }; }
  if (rec.getString("outcome") !== "in_progress") return { err: { code: 409, body: { message: "already finished" } } };
  return { rec };
}

// What the homeowner sees at the end (FR-07). Never the score or tier (BR-07).
function resultFor(app, outcome, name) {
  const s = getSettings(app);
  const vars = { name: R.firstName(name), business_name: s.getString("business_name"), business_phone: s.getString("business_phone") };
  const textField = { qualified: "txt_qualified", cold: "txt_cold", not_fit_renter: "txt_not_fit_renter", not_fit_area: "txt_not_fit_area" }[outcome];
  const out = { outcome, first_name: name ? vars.name : "", text: R.fill(s.getString(textField), vars), business_phone: vars.business_phone };
  return out;
}

function answer(app, body) {
  body = body || {};
  const data = body.data;
  if (!data || typeof data !== "object" || Array.isArray(data)) return { code: 400, body: { message: "no answer" } };
  const keys = Object.keys(data).filter((k) => ENGINE_META.indexOf(k) < 0);
  if (keys.length !== 1) return { code: 400, body: { message: "one answer at a time" } };
  const qid = keys[0];
  const value = R.validAnswer(qid, data[qid]);
  if (value === null) return { code: 400, body: { message: "That answer isn't one of the options." } };

  // Read, change and save in one transaction so two requests for the same response can't overwrite each other.
  let out;
  app.runInTransaction((tx) => {
    const f = findOpen(tx, body.token);
    if (f.err) { out = f.err; return; }
    const rec = f.rec;
    const a = readAnswers(rec);
    a[qid] = value;
    rec.set("answers", a);
    rec.set("answered_count", stepsAnswered(a, false).length);
    rec.set("last_question", qid.indexOf("q8_") === 0 ? "q8" : qid);
    rec.set("flags", R.flags(a));

    let inArea;
    let area = "";
    if (a.q4_zip) {
      const z = zipInfo(tx, a.q4_zip);
      inArea = z.in_area;
      area = z.area;
      rec.set("zip", a.q4_zip);
      rec.set("area", area);
    }
    const stop = R.stopReason(a, inArea);
    if (stop) finish(rec, stop);
    tx.save(rec);
    out = { code: 200, body: { ok: true, stop: stop ? resultFor(tx, stop, "") : null, area } };
  });
  return out;
}

// Question 9: contact details, then the server scores the stored answers and routes (FR-06, FR-07).
function contact(app, body) {
  body = body || {};
  let out, id = "", qualifiedId = "";
  // One transaction: a double tap or a retried request can't score and hand off the same response twice.
  app.runInTransaction((tx) => {
    const f = findOpen(tx, body.token);
    if (f.err) { out = f.err; return; }
    const rec = f.rec;
    const a = readAnswers(rec);

    const missing = D.STEPS.filter((st) => st.key !== "q9_contact" && st.key !== "q8" && a[st.key] === undefined).map((st) => st.key);
    if (a[R.q8Key(a)] === undefined) missing.push("q8");
    if (missing.length) { out = { code: 400, body: { message: "Please answer the earlier questions first.", missing } }; return; }
    if (R.stopReason(a, zipInfo(tx, a.q4_zip).in_area)) { out = { code: 409, body: { message: "not a fit" } }; return; }

    const c = R.cleanContact(body);
    if (!c.ok) { out = { code: 400, body: { message: "Please check your details.", errors: c.errors } }; return; }

    const sc = loadScoring(tx);
    const s = R.score(a, sc.points, sc.cutoffs);
    const outcome = R.outcomeForTier(s.tier);
    // Honeypot (hidden "company" field): a bot filled it in. Looks like success, but the lead is stored as
    // skipped and never handed off, so nobody gets texted because of it.
    const bot = String(body.company || "").trim() !== "";
    rec.load({
      name: c.contact.name, phone: c.contact.phone, email: c.contact.email, sms_consent: c.contact.sms_consent,
      score: s.score, tier: s.tier, score_breakdown: s.breakdown,
      answered_count: stepsAnswered(a, true).length, last_question: "q9_contact",
      handoff_status: bot ? "skipped" : "pending", handoff_error: bot ? "honeypot filled: likely a bot" : "",
    });
    finish(rec, outcome);
    tx.save(rec);
    id = bot ? "" : rec.id;
    if (outcome === "qualified") qualifiedId = rec.id;
    out = { code: 200, body: { ok: true, result: resultFor(tx, outcome, c.contact.name) } };
  });
  // FR-08: hand the lead to project 01 after the transaction (the HTTP call must not hold the database lock).
  // A failure is recorded and retried by the cron job; the homeowner never waits beyond the 5-second timeout.
  if (id) {
    try { H.attempt(app, app.findRecordById("responses", id)); } catch (e) { console.log("handoff error", e); }
  }
  // "Pick a time" (FR-09): a booking link from project 03 with the answers attached, or the demo booking page.
  if (qualifiedId && out && out.code === 200) {
    const rec = app.findRecordById("responses", qualifiedId);
    const link = id ? BL.create(app, rec) : "";
    const fallback = getSettings(app).getString("booking_url") || "/book.html";
    out.body.result.booking_url = link || fallback + (fallback.indexOf("?") >= 0 ? "&" : "?") + "r=" + encodeURIComponent(rec.getString("token"));
  }
  return out;
}

// FR-09: what the booking page may show about a qualified response (first name and need, nothing else).
function booking(app, token) {
  if (!TOKEN.test(String(token || ""))) return { code: 400, body: { message: "bad token" } };
  let rec;
  try { rec = app.findFirstRecordByFilter("responses", "token = {:t} && outcome = 'qualified'", { t: token }); }
  catch (_) { return { code: 404, body: { message: "not found" } }; }
  const a = readAnswers(rec);
  const s = getSettings(app);
  return { code: 200, body: { first_name: R.firstName(rec.getString("name")), need: a.q1_need || "", area: rec.getString("area"),
    business_name: s.getString("business_name"), business_phone: s.getString("business_phone") } };
}

module.exports = { getSettings, publicConfig, definition, zipCheck, zipInfo, loadScoring, start, answer, contact, booking, stepsAnswered, readAnswers };
