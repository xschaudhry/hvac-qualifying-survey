// Pure rules: answer validation, not-a-fit stops, scoring and contact cleaning.
// No PocketBase globals, so the same file runs in the hooks and in Node's test runner.
const { QUESTIONS } = require("./definition.js");

const BY_ID = {};
for (const q of QUESTIONS) BY_ID[q.id] = q;

// BR-01 defaults (the live values come from the scoring table and can be edited).
const DEFAULT_POINTS = {
  q2_urgency: { "Today": 30, "This week": 20, "This month": 10, "Just planning": 0 },
  q3_ownership: { "Own": 20, "Buying it now": 15, "Rent": 5 },
  q6_age: { "Over 15 years": 20, "10–15 years": 15, "5–10 years": 8, "Under 5 years": 3, "Not sure": 8 },
  q1_need: { "New system": 20, "No heat": 15, "AC not cooling": 15, "Tune-up or maintenance": 5, "Something else": 5 },
  q8_budget: { "Over $15k": 10, "$10–15k": 8, "$6–10k": 6, "Under $6k": 2, "Not sure yet": 4 },
  q8_symptom: { "Not turning on": 10, "Running but not cooling or heating": 8, "Leaking": 8, "Strange noise or smell": 6, "Other": 4 },
};
const DEFAULT_CUTOFFS = { hot: 70, warm: 40 }; // BR-04

const ZIP = /^[0-9]{5}$/;

// Is this a valid answer to this question? Returns the cleaned value or null.
function validAnswer(qid, value) {
  const q = BY_ID[qid];
  if (!q || typeof value !== "string") return null;
  const v = value.trim();
  if (q.type === "multipleChoiceSingle") return q.choices.some((ch) => ch.label === v) ? v : null;
  if (qid === "q4_zip") return ZIP.test(v) ? v : null;
  return v.length > 0 && v.length <= 300 ? v : null;
}

const isNewSystem = (a) => a.q1_need === "New system";
// The question-8 answer that counts is the variant matching question 1 (a stale one left by going Back is ignored).
const q8Key = (a) => (isNewSystem(a) ? "q8_budget" : "q8_symptom");

// BR-02 and BR-03: should the survey stop here? inArea is true/false once the ZIP is known, undefined before.
function stopReason(a, inArea) {
  if (a.q3_ownership === "Rent" && isNewSystem(a)) return "not_fit_renter";
  if (a.q4_zip && inArea === false) return "not_fit_area";
  return null;
}

function flags(a) {
  const f = [];
  if (a.q3_ownership === "Rent") f.push("landlord_approval"); // BR-02: renters continue for repairs, flagged
  return f;
}

// BR-01 / BR-04: score 0-100 from the stored answers only (FR-06). points: { question: { answer: n } }.
function score(a, points, cutoffs) {
  points = points || DEFAULT_POINTS;
  cutoffs = cutoffs || DEFAULT_CUTOFFS;
  const parts = [];
  for (const q of ["q2_urgency", "q3_ownership", "q6_age", "q1_need", q8Key(a)]) {
    const ans = a[q];
    const pts = ans !== undefined && points[q] && typeof points[q][ans] === "number" ? points[q][ans] : 0;
    parts.push({ question: q, answer: ans === undefined ? null : ans, points: pts });
  }
  const total = Math.max(0, Math.min(100, parts.reduce((s, p) => s + p.points, 0)));
  const tier = total >= cutoffs.hot ? "hot" : total >= cutoffs.warm ? "warm" : "cold";
  return { score: total, tier, breakdown: parts };
}

const outcomeForTier = (tier) => (tier === "hot" || tier === "warm" ? "qualified" : "cold");

function normPhone(raw) {
  let d = String(raw || "").replace(/[^\d+]/g, "");
  if (d.startsWith("+")) d = "+" + d.slice(1).replace(/\D/g, "");
  else if (d.length === 10) d = "+1" + d;
  else if (d.length === 11 && d.startsWith("1")) d = "+" + d;
  return /^\+[1-9]\d{9,14}$/.test(d) ? d : "";
}

function normEmail(raw) {
  const e = String(raw || "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 254 ? e : "";
}

// Question 9. Returns { ok: true, contact } or { ok: false, errors: { field: message } }.
function cleanContact(body) {
  body = body || {};
  const errors = {};
  const name = String(body.name || "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (name.length < 2) errors.name = "Please enter your name.";
  const phone = normPhone(body.phone);
  if (!phone) errors.phone = "Please enter a mobile number we can text.";
  const rawEmail = String(body.email || "").trim();
  const email = rawEmail ? normEmail(rawEmail) : "";
  if (rawEmail && !email) errors.email = "That email doesn't look right.";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, contact: { name, phone, email, sms_consent: body.sms_consent === true } };
}

const firstName = (name) => String(name || "").trim().split(/\s+/)[0] || "there";
const fill = (tpl, vars) => String(tpl || "").replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? vars[k] : m));

module.exports = {
  DEFAULT_POINTS, DEFAULT_CUTOFFS, validAnswer, stopReason, flags, score, outcomeForTier, q8Key,
  normPhone, normEmail, cleanContact, firstName, fill,
};
