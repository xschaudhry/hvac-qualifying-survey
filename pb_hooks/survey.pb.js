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
