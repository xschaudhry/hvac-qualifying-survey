/// <reference path="../pb_data/types.d.ts" />
// Survey store schema (FRD-02 section 8). API rules stay null = superuser only.
// The public survey page talks to custom routes in pb_hooks/survey.pb.js instead.

const created = () => ({ name: "created", type: "autodate", onCreate: true, onUpdate: false });
const updated = () => ({ name: "updated", type: "autodate", onCreate: true, onUpdate: true });
const txt = (name, max, extra) => Object.assign({ name, type: "text", max: max || 500 }, extra || {});
const num = (name, min, max, extra) => Object.assign({ name, type: "number", min, max, onlyInt: true }, extra || {});

migrate((app) => {
  app.save(new Collection({
    type: "base",
    name: "responses",
    fields: [
      txt("token", 64, { required: true }),
      { name: "started_at", type: "date", required: true },
      { name: "finished_at", type: "date" },
      txt("last_question", 40),
      num("answered_count", 0, 20),
      { name: "answers", type: "json", maxSize: 20000 },
      txt("zip", 10), txt("area", 80),
      { name: "outcome", type: "select", required: true, maxSelect: 1,
        values: ["in_progress", "qualified", "cold", "not_fit_renter", "not_fit_area", "abandoned"] },
      num("score", 0, 100),
      { name: "tier", type: "select", maxSelect: 1, values: ["hot", "warm", "cold"] },
      { name: "score_breakdown", type: "json", maxSize: 5000 },
      { name: "flags", type: "json", maxSize: 2000 },
      txt("name", 120), txt("phone", 20), { name: "email", type: "email" },
      { name: "sms_consent", type: "bool" },
      { name: "handed_off_at", type: "date" },
      { name: "handoff_status", type: "select", maxSelect: 1, values: ["off", "sent", "failed", "skipped"] },
      { name: "source", type: "select", maxSelect: 1, values: ["ad", "website", "text", "other"] },
      num("duration_s", 0, 86400),
      created(), updated(),
    ],
    indexes: [
      "CREATE UNIQUE INDEX idx_responses_token ON responses (token)",
      "CREATE INDEX idx_responses_started ON responses (started_at)",
      "CREATE INDEX idx_responses_outcome ON responses (outcome, started_at)",
    ],
  }));

  app.save(new Collection({
    type: "base",
    name: "service_area",
    fields: [
      txt("zip", 10, { required: true, pattern: "^[0-9]{5}$" }),
      txt("area", 80, { required: true }),
      { name: "active", type: "bool" },
      created(), updated(),
    ],
    indexes: ["CREATE UNIQUE INDEX idx_area_zip ON service_area (zip)"],
  }));

  app.save(new Collection({
    type: "base",
    name: "scoring",
    fields: [
      txt("question", 40, { required: true }),
      txt("answer", 120, { required: true }),
      num("points", 0, 100),
      created(), updated(),
    ],
    indexes: ["CREATE UNIQUE INDEX idx_scoring_qa ON scoring (question, answer)"],
  }));

  app.save(new Collection({
    type: "base",
    name: "settings",
    fields: [
      txt("business_name", 120, { required: true }), txt("business_phone", 30),
      txt("booking_url", 300),
      { name: "handoff_enabled", type: "bool" }, txt("handoff_url", 300),
      num("hot_min", 0, 100), num("warm_min", 0, 100),
      txt("txt_qualified", 400), txt("txt_cold", 400), txt("txt_not_fit_renter", 400), txt("txt_not_fit_area", 400),
      created(), updated(),
    ],
  }));
}, (app) => {
  for (const n of ["settings", "scoring", "service_area", "responses"]) {
    try { app.delete(app.findCollectionByNameOrId(n)); } catch (_) {}
  }
});
