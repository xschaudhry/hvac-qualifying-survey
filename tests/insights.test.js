// Unit tests for the survey insights numbers (pb_hooks/lib/insights.js, FR-10).
const test = require("node:test");
const assert = require("node:assert/strict");
const { insights, median } = require("../pb_hooks/lib/insights.js");

const NOW = Date.parse("2026-11-28T12:00:00Z");
const r = (daysAgo, outcome, answered, extra) => Object.assign({
  started_at: new Date(NOW - daysAgo * 86400000).toISOString().replace("T", " "), outcome, answered_count: answered, source: "ad",
}, extra || {});

const ROWS = [
  r(1, "qualified", 9, { tier: "hot", duration_s: 50 }),
  r(2, "qualified", 9, { tier: "warm", duration_s: 70, source: "website" }),
  r(2, "cold", 9, { tier: "cold", duration_s: 90 }),
  r(3, "not_fit_renter", 3),
  r(3, "not_fit_area", 4),
  r(4, "in_progress", 8),   // stopped at step 9 (contact)
  r(5, "in_progress", 8),   // stopped at step 9
  r(6, "in_progress", 2),   // stopped at step 3
  r(10, "qualified", 9, { tier: "hot", duration_s: 40 }), // previous 7 days
  r(20, "in_progress", 1),  // outside both windows
];

test("KPIs for 7 days count only responses started in the window", () => {
  const s = insights(ROWS, NOW, 7);
  assert.equal(s.started, 8);
  assert.equal(s.completed, 3); assert.equal(s.completed_pct, 3 / 8);
  assert.equal(s.qualified, 2); assert.equal(s.hot, 1); assert.equal(s.warm, 1); assert.equal(s.cold, 1);
  assert.equal(s.not_fit, 2); assert.equal(s.not_fit_renter, 1); assert.equal(s.not_fit_area, 1);
  assert.equal(s.stopped, 3);
  assert.equal(s.median_s, 70);
  assert.deepEqual(s.prev, { started: 1, qualified: 1, completed_pct: 1 });
});

test("drop-off funnel: answered per step, and who left at each step", () => {
  const s = insights(ROWS, NOW, 7);
  assert.deepEqual(s.funnel.map((f) => f.answered), [8, 8, 7, 6, 5, 5, 5, 5, 3]);
  assert.deepEqual(s.funnel.map((f) => f.dropped), [0, 0, 1, 0, 0, 0, 0, 0, 2]);
  assert.deepEqual(s.biggest_drop, { step: 9, label: "Contact details", dropped: 2 });
  // Not-a-fit responses lower the bars after their step but are never counted as drop-offs.
  assert.equal(s.funnel.reduce((n, f) => n + f.dropped, 0), s.stopped);
});

test("sources, empty windows and medians", () => {
  const s = insights(ROWS, NOW, 7);
  assert.deepEqual(s.sources, { ad: { started: 7, qualified: 1 }, website: { started: 1, qualified: 1 } });
  const empty = insights([], NOW, 30);
  assert.equal(empty.started, 0); assert.equal(empty.completed_pct, null); assert.equal(empty.median_s, null); assert.equal(empty.biggest_drop, null);
  assert.equal(median([3, 1, 2]), 2); assert.equal(median([4, 1, 2, 3]), 2.5); assert.equal(median([]), null);
});
