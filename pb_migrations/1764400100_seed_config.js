/// <reference path="../pb_data/types.d.ts" />
// Demo configuration for "Peak Comfort HVAC" (fictional): settings, service area (D-5)
// and default scoring (BR-01, BR-04). Demo responses are seeded in M2.
const AREA = [
  ["48201", "Detroit (Midtown)"], ["48202", "Detroit (New Center)"], ["48203", "Highland Park"],
  ["48204", "Detroit (West)"], ["48205", "Detroit (East)"], ["48206", "Detroit (Boston-Edison)"],
  ["48207", "Detroit (Rivertown)"], ["48208", "Detroit (Woodbridge)"], ["48209", "Detroit (Southwest)"],
  ["48212", "Hamtramck"], ["48220", "Ferndale"], ["48067", "Royal Oak"], ["48124", "Dearborn"],
];
migrate((app) => {
  const s = new Record(app.findCollectionByNameOrId("settings"));
  s.load({
    business_name: "Peak Comfort HVAC", business_phone: "(313) 555-0100",
    booking_url: "/book.html", handoff_enabled: true, handoff_url: "http://localhost:5678/webhook/lead/survey",
    hot_min: 70, warm_min: 40,
    txt_qualified: "Pick a time for a tech to come out. Booking takes 10 seconds.",
    txt_cold: "We've got your details and someone from our team will be in touch.",
    txt_not_fit_renter: "For a new system in a rented home, your landlord needs to request the work. For a repair, we can still help.",
    txt_not_fit_area: "We don't cover that ZIP code yet. Call us and we'll point you to someone who does.",
  });
  app.save(s);

  const area = app.findCollectionByNameOrId("service_area");
  for (const [zip, name] of AREA) {
    const r = new Record(area); r.load({ zip, area: name, active: true }); app.save(r);
  }
  // Default points live in one place: pb_hooks/lib/rules.js (BR-01).
  const SCORING = require(`${__hooks}/lib/rules.js`).DEFAULT_POINTS;
  const scoring = app.findCollectionByNameOrId("scoring");
  for (const q of Object.keys(SCORING)) for (const a of Object.keys(SCORING[q])) {
    const r = new Record(scoring); r.load({ question: q, answer: a, points: SCORING[q][a] }); app.save(r);
  }
}, (app) => {
  for (const n of ["settings", "service_area", "scoring"]) {
    app.db().newQuery("DELETE FROM " + n).execute();
  }
});
