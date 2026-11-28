/// <reference path="../pb_data/types.d.ts" />
// PocketBase's built-in rate limiter: per-IP caps on the public survey routes, slowed sign-ins.
migrate((app) => {
  const s = app.settings();
  s.rateLimits.enabled = true;
  s.rateLimits.rules = [
    { label: "/api/survey/", maxRequests: 300, duration: 60, audience: "@guest" }, // one survey is about 15 requests
    { label: "*:auth", maxRequests: 5, duration: 15 },
    { label: "/api/batch", maxRequests: 3, duration: 1 },
    { label: "/api/", maxRequests: 300, duration: 10 },
  ];
  app.save(s);
}, (app) => {
  const s = app.settings();
  s.rateLimits.enabled = false;
  app.save(s);
});
