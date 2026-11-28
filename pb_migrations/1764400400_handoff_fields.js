/// <reference path="../pb_data/types.d.ts" />
// M3: hand-off bookkeeping (FR-08). "pending" = not tried yet; failed hand-offs are retried by a cron job.
migrate((app) => {
  const c = app.findCollectionByNameOrId("responses");
  const status = c.fields.getByName("handoff_status");
  status.values = ["off", "pending", "sent", "failed", "skipped"];
  c.fields.add(new NumberField({ name: "handoff_attempts", min: 0, max: 20, onlyInt: true }));
  c.fields.add(new TextField({ name: "handoff_error", max: 300 }));
  app.save(c);
}, (app) => {
  const c = app.findCollectionByNameOrId("responses");
  c.fields.removeByName("handoff_attempts");
  c.fields.removeByName("handoff_error");
  c.fields.getByName("handoff_status").values = ["off", "sent", "failed", "skipped"];
  app.save(c);
});
