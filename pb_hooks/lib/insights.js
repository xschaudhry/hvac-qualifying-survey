// FR-10 Survey insights, as one pure function so the numbers can be checked by hand (AC-08).
// No PocketBase globals: runs in the hooks and in Node's test runner.
//
// Definitions (the same ones the page explains):
//   started      responses whose started_at is inside the window
//   completed    reached the end: gave contact details (outcome qualified or cold)
//   qualified    outcome qualified (Hot or Warm)
//   not a fit    outcome not_fit_renter or not_fit_area (ended early on purpose, not a drop-off)
//   stopped      outcome in_progress or abandoned: never finished (the drop-offs)
//   answered[i]  responses that answered step i (answered_count >= i), steps 1-9
//   dropped[i]   stopped responses whose last answered step is i-1 (they left at step i)
//   median time  median duration_s of completed responses
const { STEPS } = require("./definition.js");

const DAY = 86400000;
const toMs = (s) => (s ? Date.parse(String(s).replace(" ", "T")) : NaN);
const NOT_FIT = ["not_fit_renter", "not_fit_area"];
const STOPPED = ["in_progress", "abandoned"];

function median(xs) {
  const a = xs.filter((x) => typeof x === "number" && !isNaN(x)).sort((x, y) => x - y);
  if (!a.length) return null;
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

function summarise(rows) {
  const out = { started: rows.length, completed: 0, qualified: 0, hot: 0, warm: 0, cold: 0, not_fit_renter: 0, not_fit_area: 0, stopped: 0 };
  for (const r of rows) {
    if (r.outcome === "qualified") { out.qualified++; out.completed++; if (r.tier === "hot") out.hot++; else out.warm++; }
    else if (r.outcome === "cold") { out.cold++; out.completed++; }
    else if (r.outcome === "not_fit_renter") out.not_fit_renter++;
    else if (r.outcome === "not_fit_area") out.not_fit_area++;
    else if (STOPPED.indexOf(r.outcome) >= 0) out.stopped++;
  }
  out.not_fit = out.not_fit_renter + out.not_fit_area;
  out.completed_pct = out.started ? out.completed / out.started : null;
  out.median_s = median(rows.filter((r) => r.outcome === "qualified" || r.outcome === "cold").map((r) => r.duration_s));
  return out;
}

// rows: every response started in the last 2 x days (the previous period is used for the comparison).
function insights(rows, nowMs, days) {
  const from = nowMs - days * DAY, prevFrom = nowMs - 2 * days * DAY;
  const cur = rows.filter((r) => { const t = toMs(r.started_at); return t >= from && t <= nowMs; });
  const prev = rows.filter((r) => { const t = toMs(r.started_at); return t >= prevFrom && t < from; });
  const s = summarise(cur);
  const p = summarise(prev);

  const funnel = STEPS.map((st, i) => {
    const step = i + 1;
    return {
      step, key: st.key, label: st.label,
      answered: cur.filter((r) => (r.answered_count || 0) >= step).length,
      dropped: cur.filter((r) => STOPPED.indexOf(r.outcome) >= 0 && (r.answered_count || 0) === step - 1).length,
    };
  });
  let biggest = null;
  for (const f of funnel) if (f.dropped > 0 && (!biggest || f.dropped > biggest.dropped)) biggest = f;

  const sources = {};
  for (const r of cur) {
    const k = r.source || "other";
    if (!sources[k]) sources[k] = { started: 0, qualified: 0 };
    sources[k].started++;
    if (r.outcome === "qualified") sources[k].qualified++;
  }

  return Object.assign({ days, from: new Date(from).toISOString(), to: new Date(nowMs).toISOString() }, s, {
    prev: { started: p.started, qualified: p.qualified, completed_pct: p.completed_pct },
    funnel, biggest_drop: biggest ? { step: biggest.step, label: biggest.label, dropped: biggest.dropped } : null, sources });
}

module.exports = { insights, summarise, median, DAY };
