/// <reference path="../pb_data/types.d.ts" />
// FR-15: about 120 demo survey responses over the last 90 days for "Peak Comfort HVAC" (fictional),
// so the owner pages have data on first run: completed, partial (stopped part-way) and not-a-fit.
// Deterministic (fixed seed). Phone numbers use the reserved 555-01xx range; emails use example.com.
// Scores come from the same rules the live survey uses.
migrate((app) => {
  const R = require(`${__hooks}/lib/rules.js`);
  let seed = 20261128;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const pick = (pairs) => { // [[value, weight], ...]
    const total = pairs.reduce((s, p) => s + p[1], 0);
    let x = rnd() * total;
    for (const p of pairs) { x -= p[1]; if (x <= 0) return p[0]; }
    return pairs[pairs.length - 1][0];
  };

  const area = {};
  for (const r of app.findRecordsByFilter("service_area", "active = true", "", 200, 0)) area[r.getString("zip")] = r.getString("area");
  const inZips = Object.keys(area);
  const outZips = ["49503", "48823", "48601", "48104", "48911"];

  const people = ["Maria Rodriguez", "James Turner", "Aisha Khan", "Ben Walker", "Priya Shah", "Tom Hughes", "Grace Lee", "Omar Haddad",
    "Lucy Bennett", "Daniel Kim", "Nora Fischer", "Sam Okafor", "Hannah Price", "Victor Mensah", "Ella Novak", "Ravi Patel", "Chloe Martin",
    "Marcus Reed", "Ivy Chen", "Leo Brooks", "Zara Ali", "Owen Clarke", "Mia Santos", "Ethan Gray", "Layla Hassan", "Noah Fisher",
    "Sofia Rossi", "Liam Murphy", "Ava Thompson", "Kofi Asante", "Rosa Delgado", "Jamal Wright", "Erin Walsh", "Hugo Laurent"];

  // Chance of quitting before each step (step 9 = contact details is where most people stop).
  const QUIT = { q2_urgency: 0.04, q3_ownership: 0.03, q4_zip: 0.04, q5_home: 0.02, q6_age: 0.02, q7_system: 0.02, q8: 0.02, q9_contact: 0.08 };
  const col = app.findCollectionByNameOrId("responses");
  const DAY = 86400000, now = Date.now();
  const N = 122;

  for (let i = 0; i < N; i++) {
    // More responses recently (ads ramping up): bias towards the last 30 days.
    const ageDays = rnd() < 0.7 ? rnd() * 30 : 30 + rnd() * 60;
    const hour = pick([[8, 2], [10, 3], [12, 3], [14, 2], [17, 3], [19, 4], [21, 3], [23, 1]]);
    // Local Detroit hour (UTC-5) on that day; never in the last hour.
    const dayStart = Math.floor((now - ageDays * DAY) / DAY) * DAY;
    const started = Math.min(dayStart + (hour + 5) * 3600000 + Math.floor(rnd() * 3600000), now - 3600000);
    const source = pick([["ad", 6], ["website", 3], ["text", 1]]);

    const a = {};
    let outcome = "in_progress", quitAt = null;
    const steps = [
      ["q1_need", () => pick([["AC not cooling", 5], ["No heat", 4], ["New system", 4], ["Tune-up or maintenance", 5], ["Something else", 2]])],
      ["q2_urgency", () => pick([["Today", 3], ["This week", 4], ["This month", 3], ["Just planning", 5]])],
      ["q3_ownership", () => pick([["Own", 12], ["Rent", 3], ["Buying it now", 1]])],
      ["q4_zip", () => (rnd() < 0.08 ? outZips[Math.floor(rnd() * outZips.length)] : inZips[Math.floor(rnd() * inZips.length)])],
      ["q5_home", () => pick([["Single-family", 10], ["Townhouse", 3], ["Condo or apartment", 2], ["Mobile home", 1]])],
      ["q6_age", () => pick([["Under 5 years", 2], ["5–10 years", 3], ["10–15 years", 4], ["Over 15 years", 4], ["Not sure", 2]])],
      ["q7_system", () => pick([["Gas furnace + AC", 8], ["Heat pump", 3], ["Electric", 2], ["Boiler", 1], ["Not sure", 1]])],
      ["q8", () => null],
    ];
    for (const [key, gen] of steps) {
      if (QUIT[key] && rnd() < QUIT[key]) { quitAt = key; break; }
      if (key === "q8") {
        const k = R.q8Key(a);
        a[k] = k === "q8_budget"
          ? pick([["Under $6k", 1], ["$6–10k", 3], ["$10–15k", 3], ["Over $15k", 1], ["Not sure yet", 2]])
          : pick([["Not turning on", 3], ["Running but not cooling or heating", 4], ["Strange noise or smell", 2], ["Leaking", 1], ["Other", 1]]);
      } else {
        a[key] = gen();
      }
      const stop = R.stopReason(a, a.q4_zip ? area[a.q4_zip] !== undefined : undefined);
      if (stop) { outcome = stop; break; }
    }
    if (!quitAt && outcome === "in_progress" && rnd() < QUIT.q9_contact) quitAt = "q9_contact";

    const answered = Object.keys(a).length;
    const last = Object.keys(a).pop() || "";
    const rec = new Record(col);
    const data = {
      token: $security.randomString(32), started_at: new Date(started).toISOString(), answers: a,
      last_question: last.indexOf("q8_") === 0 ? "q8" : last, answered_count: answered, source, flags: R.flags(a),
      zip: a.q4_zip || "", area: (a.q4_zip && area[a.q4_zip]) || "",
    };
    const dur = Math.round(28 + rnd() * 60 + (rnd() < 0.15 ? rnd() * 120 : 0)); // seconds; median about a minute
    if (outcome !== "in_progress") {
      data.outcome = outcome;
      data.finished_at = new Date(started + Math.round(dur * answered / 9) * 1000).toISOString();
      data.duration_s = Math.round(dur * answered / 9);
    } else if (quitAt) {
      data.outcome = "in_progress"; // stopped part-way: never finished
    } else {
      const name = people[Math.floor(rnd() * people.length)];
      const s = R.score(a);
      data.outcome = R.outcomeForTier(s.tier);
      data.score = s.score; data.tier = s.tier; data.score_breakdown = s.breakdown;
      data.name = name;
      data.phone = "+1313555" + String(100 + Math.floor(rnd() * 99)).padStart(4, "0");
      data.email = rnd() < 0.6 ? name.toLowerCase().replace(/[^a-z]+/g, ".") + "@example.com" : "";
      data.sms_consent = rnd() < 0.85;
      data.answered_count = 9; data.last_question = "q9_contact";
      data.finished_at = new Date(started + dur * 1000).toISOString();
      data.duration_s = dur;
      data.handoff_status = "sent"; data.handoff_attempts = 1;
      data.handed_off_at = new Date(started + (dur + 1) * 1000).toISOString();
    }
    rec.load(data);
    app.save(rec);
  }
}, (app) => {
  app.db().newQuery("DELETE FROM responses").execute();
});
