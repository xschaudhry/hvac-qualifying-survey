/// <reference path="../pb_data/types.d.ts" />
// Public survey routes (no login). Each handler runs in its own JS context,
// so the logic comes from lib/survey.js via require() inside the handler.

routerAdd("GET", "/api/survey/config", (e) => {
  const S = require(`${__hooks}/lib/survey.js`);
  const r = S.publicConfig(e.app);
  return e.json(r.code, r.body);
});

routerAdd("GET", "/api/survey/definition", (e) => {
  const S = require(`${__hooks}/lib/survey.js`);
  const r = S.definition();
  return e.json(r.code, r.body);
});

routerAdd("GET", "/api/survey/zip/{zip}", (e) => {
  const S = require(`${__hooks}/lib/survey.js`);
  const r = S.zipCheck(e.app, e.request.pathValue("zip"));
  return e.json(r.code, r.body);
});

routerAdd("POST", "/api/survey/start", (e) => {
  const S = require(`${__hooks}/lib/survey.js`);
  const r = S.start(e.app, e.requestInfo().body);
  return e.json(r.code, r.body);
});

routerAdd("POST", "/api/survey/answer", (e) => {
  const S = require(`${__hooks}/lib/survey.js`);
  const r = S.answer(e.app, e.requestInfo().body);
  return e.json(r.code, r.body);
});

routerAdd("POST", "/api/survey/contact", (e) => {
  const S = require(`${__hooks}/lib/survey.js`);
  const r = S.contact(e.app, e.requestInfo().body);
  return e.json(r.code, r.body);
});

routerAdd("GET", "/api/survey/booking/{token}", (e) => {
  const S = require(`${__hooks}/lib/survey.js`);
  const r = S.booking(e.app, e.request.pathValue("token"));
  return e.json(r.code, r.body);
});

// ---- owner pages (superuser only) ----
// FR-10: survey insights for the last 7, 30 or 90 days.
routerAdd("GET", "/api/survey/admin/insights", (e) => {
  const I = require(`${__hooks}/lib/insights.js`);
  const days = [7, 30, 90].indexOf(Number(e.request.url.query().get("days"))) >= 0 ? Number(e.request.url.query().get("days")) : 30;
  const now = Date.now();
  const since = new Date(now - 2 * days * I.DAY).toISOString().replace("T", " ");
  const recs = e.app.findRecordsByFilter("responses", "started_at >= {:since}", "started_at", 100000, 0, { since });
  const rows = recs.map((r) => ({
    started_at: r.getString("started_at"), outcome: r.getString("outcome"), tier: r.getString("tier"),
    answered_count: r.getInt("answered_count"), duration_s: r.getInt("duration_s"), source: r.getString("source"),
  }));
  return e.json(200, I.insights(rows, now, days));
}, $apis.requireSuperuserAuth());

// Settings page: is the hand-off secret configured, and how many hand-offs failed? (never returns the secret)
routerAdd("GET", "/api/survey/admin/status", (e) => {
  const failed = e.app.findRecordsByFilter("responses", "handoff_status = 'failed'", "", 1000, 0).length;
  return e.json(200, { handoff_secret_set: !!$os.getenv("HANDOFF_SECRET"), handoff_failed: failed });
}, $apis.requireSuperuserAuth());

// Owner only: retry failed hand-offs now instead of waiting for the cron job.
routerAdd("POST", "/api/survey/admin/handoff-retry", (e) => {
  const H = require(`${__hooks}/lib/handoff.js`);
  return e.json(200, H.retry(e.app));
}, $apis.requireSuperuserAuth());

// FR-08: retry failed hand-offs to project 01 every 2 minutes (up to 4 attempts, last 24 hours).
cronAdd("survey-handoff-retry", "*/2 * * * *", () => {
  const H = require(`${__hooks}/lib/handoff.js`);
  const r = H.retry($app);
  if (r.tried) console.log(`handoff retry: ${r.sent}/${r.tried} sent`);
});
