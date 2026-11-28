// Survey store logic. Plain functions (app, input) -> { code, body } so the route file stays thin.
// M1: start a response and save answers as they arrive (partial responses, FR-04).
// Scoring, routing and the not-a-fit rules arrive in M2/M3.

const QID = /^q[0-9a-z_]{1,30}$/;
const TOKEN = /^[A-Za-z0-9]{32}$/;
const SOURCES = ["ad", "website", "text", "other"];
// Extra keys the Formbricks engine adds next to an answer (openText sends its input type).
const ENGINE_META = ["inputType"];

function getSettings(app) {
  return app.findFirstRecordByFilter("settings", "id != ''");
}

function publicConfig(app) {
  const s = getSettings(app);
  return { code: 200, body: { business_name: s.getString("business_name"), business_phone: s.getString("business_phone") } };
}

function start(app, body) {
  const source = SOURCES.indexOf(String((body && body.source) || "")) >= 0 ? body.source : "other";
  const r = new Record(app.findCollectionByNameOrId("responses"));
  const token = $security.randomString(32);
  r.load({ token, started_at: new Date().toISOString(), outcome: "in_progress", answers: {}, answered_count: 0, source });
  app.save(r);
  return { code: 200, body: { token } };
}

// Clean one answer value from the survey engine: strings (choices, text) or a small object.
function cleanValue(v) {
  if (typeof v === "string") return v.trim().slice(0, 300);
  if (typeof v === "number" || typeof v === "boolean") return v;
  if (Array.isArray(v)) return v.slice(0, 10).map((x) => String(x).slice(0, 120));
  return null;
}

function answer(app, body) {
  body = body || {};
  if (!TOKEN.test(String(body.token || ""))) return { code: 400, body: { message: "bad token" } };
  const data = body.data;
  if (!data || typeof data !== "object" || Array.isArray(data)) return { code: 400, body: { message: "no answer" } };
  const keys = Object.keys(data).filter((k) => ENGINE_META.indexOf(k) < 0);
  if (keys.length < 1 || keys.length > 3) return { code: 400, body: { message: "bad answer" } };

  let rec;
  try { rec = app.findFirstRecordByFilter("responses", "token = {:t}", { t: body.token }); }
  catch (_) { return { code: 404, body: { message: "unknown response" } }; }
  if (rec.getString("outcome") !== "in_progress") return { code: 409, body: { message: "already finished" } };

  // JSON fields come back from PocketBase as raw bytes; read them as a string and parse.
  let answers = {};
  try { answers = JSON.parse(rec.getString("answers") || "{}") || {}; } catch (_) { answers = {}; }
  if (typeof answers !== "object" || Array.isArray(answers)) answers = {};
  let last = rec.getString("last_question");
  for (const k of keys) {
    if (!QID.test(k)) return { code: 400, body: { message: "bad question id" } };
    const v = cleanValue(data[k]);
    if (v === null) return { code: 400, body: { message: "bad value" } };
    answers[k] = v;
    last = k;
  }
  rec.set("answers", answers);
  rec.set("last_question", last);
  rec.set("answered_count", Object.keys(answers).length);
  if (body.finished === true) {
    const now = new Date();
    rec.set("finished_at", now.toISOString());
    const started = new Date(rec.getDateTime("started_at").string().replace(" ", "T"));
    rec.set("duration_s", Math.max(0, Math.round((now - started) / 1000)));
  }
  app.save(rec);
  return { code: 200, body: { ok: true, answered: Object.keys(answers).length, stop: null } };
}

module.exports = { getSettings, publicConfig, start, answer, cleanValue };
