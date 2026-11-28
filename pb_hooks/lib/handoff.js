// FR-08: hand qualified and Cold leads to project 01 (speed-to-lead) through its survey webhook.
// Hot/Warm -> route "instant" (project 01 sends its under-60-second text). Cold -> route "nurture"
// (follow-ups only, no booking push: BR-04). Not-a-fit leads are never handed off (BR-05).
// The shared secret comes from the HANDOFF_SECRET environment variable (same value as project 01's
// WEBHOOK_SECRET); it is never stored in the database.
const R = require(`${__hooks}/lib/rules.js`);

const MAX_ATTEMPTS = 4;
const SERVICE = {
  "AC not cooling": "AC repair", "No heat": "heating repair", "New system": "a new system",
  "Tune-up or maintenance": "a tune-up", "Something else": "HVAC help",
};
const TIER = { hot: "Hot", warm: "Warm", cold: "Cold" };

function readJson(rec, field, fallback) {
  try { const v = JSON.parse(rec.getString(field) || "null"); return v === null ? fallback : v; } catch (_) { return fallback; }
}

// The payload project 01 receives. Pure apart from reading the record.
function payload(rec) {
  const a = readJson(rec, "answers", {});
  const flags = readJson(rec, "flags", []);
  const tier = rec.getString("tier");
  const parts = [
    `Survey: score ${rec.getInt("score")} (${TIER[tier] || tier})`,
    rec.getString("area") || rec.getString("zip"),
    a.q2_urgency, a.q3_ownership, a.q6_age, a[R.q8Key(a)],
  ].filter(Boolean);
  if (flags.indexOf("landlord_approval") >= 0) parts.push("renter: landlord approval may be needed");
  return {
    source: "survey",
    route: tier === "cold" ? "nurture" : "instant",
    name: rec.getString("name"), phone: rec.getString("phone"), email: rec.getString("email"),
    zip: rec.getString("zip"), service: SERVICE[a.q1_need] || "HVAC help",
    sms_consent: rec.getBool("sms_consent"),
    received_at: rec.getDateTime("finished_at").string().replace(" ", "T"),
    external_ref: "survey:" + rec.id,
    note: parts.join(" · ").slice(0, 300),
  };
}

function shouldHandOff(rec) {
  const o = rec.getString("outcome");
  return o === "qualified" || o === "cold";
}

// Try once. Saves the result on the record and returns the status.
function attempt(app, rec) {
  const s = app.findFirstRecordByFilter("settings", "id != ''");
  if (!shouldHandOff(rec)) { rec.set("handoff_status", "skipped"); app.save(rec); return "skipped"; }
  if (!s.getBool("handoff_enabled")) { rec.set("handoff_status", "off"); app.save(rec); return "off"; }

  const url = s.getString("handoff_url");
  const secret = $os.getenv("HANDOFF_SECRET");
  let err = "";
  if (!url) err = "No hand-off URL in settings";
  else if (!secret) err = "HANDOFF_SECRET is not set";
  else {
    try {
      const res = $http.send({
        url, method: "POST", timeout: 5,
        headers: { "Content-Type": "application/json", "X-Webhook-Secret": secret },
        body: JSON.stringify(payload(rec)),
      });
      if (res.statusCode < 200 || res.statusCode >= 300) err = "HTTP " + res.statusCode;
    } catch (e) {
      err = String(e && e.message ? e.message : e).slice(0, 200);
    }
  }
  rec.set("handoff_attempts", rec.getInt("handoff_attempts") + 1);
  if (err) {
    rec.set("handoff_status", "failed");
    rec.set("handoff_error", err.slice(0, 300));
  } else {
    rec.set("handoff_status", "sent");
    rec.set("handoff_error", "");
    rec.set("handed_off_at", new Date().toISOString());
  }
  app.save(rec);
  return err ? "failed" : "sent";
}

// Cron: retry failed or never-tried hand-offs from the last 24 hours, up to MAX_ATTEMPTS each.
function retry(app) {
  const since = new Date(Date.now() - 86400000).toISOString().replace("T", " ");
  const recs = app.findRecordsByFilter("responses",
    "(handoff_status = 'failed' || handoff_status = 'pending') && handoff_attempts < {:max} && finished_at >= {:since}",
    "finished_at", 50, 0, { max: MAX_ATTEMPTS, since });
  let sent = 0;
  for (const r of recs) if (attempt(app, r) === "sent") sent++;
  return { tried: recs.length, sent };
}

module.exports = { payload, attempt, retry, shouldHandOff, MAX_ATTEMPTS, SERVICE };
