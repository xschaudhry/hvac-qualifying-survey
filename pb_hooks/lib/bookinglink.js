// "Pick a time" for qualified leads: ask project 03 (booking + reminders) for a booking link with the lead's
// details and survey answers attached (FRD-03 FR-05, D-5). Server to server with a shared secret:
// BOOKING_API (project 03's address, e.g. http://127.0.0.1:8110) and BOOKING_SECRET in .env.
// If project 03 isn't set up or doesn't answer within 4 seconds, the caller falls back to the demo booking page.
const H = require(`${__hooks}/lib/handoff.js`);

function readJson(rec, field, fallback) {
  try { const v = JSON.parse(rec.getString(field) || "null"); return v === null ? fallback : v; } catch (_) { return fallback; }
}

function payload(rec) {
  const a = readJson(rec, "answers", {});
  const summary = [a.q1_need, a.q2_urgency && a.q2_urgency.toLowerCase(), rec.getString("zip")].filter(Boolean).join(" · ");
  return {
    source: "survey", name: rec.getString("name"), phone: rec.getString("phone"), email: rec.getString("email"),
    zip: rec.getString("zip"), sms_consent: rec.getBool("sms_consent"), need: H.SERVICE[a.q1_need] || "HVAC visit",
    summary, answers: a, score: rec.getInt("score"), tier: rec.getString("tier"), external_ref: "survey:" + rec.id,
  };
}

// Returns the booking link URL, or "" if project 03 isn't available.
function create(app, rec) {
  const api = ($os.getenv("BOOKING_API") || "").replace(/\/+$/, "");
  const secret = $os.getenv("BOOKING_SECRET");
  if (!api || !secret) return "";
  try {
    const res = $http.send({ url: api + "/api/booking/links", method: "POST", timeout: 4,
      headers: { "Content-Type": "application/json", "X-Booking-Secret": secret }, body: JSON.stringify(payload(rec)) });
    if (res.statusCode !== 200) return "";
    const url = res.json && res.json.url;
    return typeof url === "string" && /^https?:\/\//.test(url) ? url : "";
  } catch (e) {
    console.log("booking link error", e);
    return "";
  }
}

module.exports = { payload, create };
