// Unit tests for the pure survey rules (pb_hooks/lib/rules.js) and the survey definition.
// Run: npm run test:unit
const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../pb_hooks/lib/rules.js");
const D = require("../pb_hooks/lib/definition.js");

const maria = { q1_need: "AC not cooling", q2_urgency: "Today", q3_ownership: "Own", q4_zip: "48202", q5_home: "Single-family",
  q6_age: "Over 15 years", q7_system: "Gas furnace + AC", q8_symptom: "Not turning on" };

test("definition: 8 engine questions, unique ids, both question-8 variants end the engine part", () => {
  const ids = D.QUESTIONS.map((q) => q.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(ids, ["q1_need", "q2_urgency", "q3_ownership", "q4_zip", "q5_home", "q6_age", "q7_system", "q8_symptom", "q8_budget"]);
  for (const id of ["q8_symptom", "q8_budget"]) {
    assert.deepEqual(D.QUESTIONS.find((q) => q.id === id).logic, [{ condition: "submitted", destination: "end" }]);
  }
  assert.equal(D.STEPS.length, 9);
  assert.equal(D.survey().thankYouCard.enabled, false);
});

test("every scored answer is a real option in the survey (scoring and questions can't drift)", () => {
  for (const q of Object.keys(R.DEFAULT_POINTS)) {
    const labels = D.QUESTIONS.find((x) => x.id === q).choices.map((c) => c.label);
    assert.deepEqual(Object.keys(R.DEFAULT_POINTS[q]).sort(), labels.slice().sort(), q);
  }
});

test("validAnswer: only defined options and 5-digit ZIPs", () => {
  assert.equal(R.validAnswer("q1_need", " New system "), "New system");
  assert.equal(R.validAnswer("q1_need", "Free stuff"), null);
  assert.equal(R.validAnswer("q4_zip", "48202"), "48202");
  for (const z of ["4820", "482021", "48a02", ""]) assert.equal(R.validAnswer("q4_zip", z), null, z);
  assert.equal(R.validAnswer("score", "100"), null);
  assert.equal(R.validAnswer("q2_urgency", 5), null);
});

test("BR-02: renter + new system stops; renter + repair continues, flagged", () => {
  assert.equal(R.stopReason({ q1_need: "New system", q3_ownership: "Rent" }), "not_fit_renter");
  assert.equal(R.stopReason({ q1_need: "No heat", q3_ownership: "Rent" }), null);
  assert.deepEqual(R.flags({ q3_ownership: "Rent" }), ["landlord_approval"]);
  assert.equal(R.stopReason({ q1_need: "New system", q3_ownership: "Own" }), null);
});

test("BR-03: out-of-area ZIP stops, in-area or unknown continues", () => {
  assert.equal(R.stopReason({ q4_zip: "49503" }, false), "not_fit_area");
  assert.equal(R.stopReason({ q4_zip: "48202" }, true), null);
  assert.equal(R.stopReason({ q1_need: "No heat" }, undefined), null);
});

test("BR-01/BR-04: scores and tiers", () => {
  const m = R.score(maria);
  assert.equal(m.score, 95); assert.equal(m.tier, "hot");
  assert.deepEqual(m.breakdown.map((p) => p.points), [30, 20, 20, 15, 10]);
  const james = R.score({ q1_need: "New system", q2_urgency: "This week", q3_ownership: "Own", q6_age: "10–15 years", q8_budget: "Over $15k" });
  assert.equal(james.score, 85);
  const sam = R.score({ q1_need: "Tune-up or maintenance", q2_urgency: "Just planning", q3_ownership: "Rent", q6_age: "Under 5 years", q8_symptom: "Other" });
  assert.equal(sam.score, 17); assert.equal(sam.tier, "cold");
  assert.equal(R.score({ q2_urgency: "This week", q3_ownership: "Own" }).tier, "warm"); // 40 = warm
  assert.equal(R.outcomeForTier("hot"), "qualified"); assert.equal(R.outcomeForTier("warm"), "qualified"); assert.equal(R.outcomeForTier("cold"), "cold");
});

test("score uses the question-8 variant that matches question 1 (a stale answer from going Back is ignored)", () => {
  const s = R.score(Object.assign({}, maria, { q8_budget: "Over $15k" }));
  assert.equal(s.breakdown[4].question, "q8_symptom");
  assert.equal(s.score, 95);
});

test("score follows the owner's points and cut-offs, capped at 100", () => {
  const points = JSON.parse(JSON.stringify(R.DEFAULT_POINTS));
  points.q2_urgency.Today = 80;
  const s = R.score(maria, points, { hot: 90, warm: 50 });
  assert.equal(s.score, 100); assert.equal(s.tier, "hot");
  assert.equal(R.score({ q2_urgency: "This week" }, R.DEFAULT_POINTS, { hot: 90, warm: 15 }).tier, "warm");
});

test("cleanContact: name and mobile required, email optional but checked", () => {
  assert.deepEqual(R.cleanContact({ name: "  Maria   Rodriguez ", phone: "(313) 555-0170", sms_consent: true }).contact,
    { name: "Maria Rodriguez", phone: "+13135550170", email: "", sms_consent: true });
  const bad = R.cleanContact({ name: "M", phone: "555", email: "nope" });
  assert.equal(bad.ok, false);
  assert.deepEqual(Object.keys(bad.errors).sort(), ["email", "name", "phone"]);
  assert.equal(R.cleanContact({ name: "Al Bo", phone: "3135550170", sms_consent: "yes" }).contact.sms_consent, false);
});

test("text helpers", () => {
  assert.equal(R.firstName("Maria Rodriguez"), "Maria");
  assert.equal(R.firstName(""), "there");
  assert.equal(R.fill("Hi {name}, call {phone} {x}", { name: "Maria", phone: "1" }), "Hi Maria, call 1 {x}");
});
