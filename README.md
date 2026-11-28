# 9-question HVAC qualifying survey

TRXmode portfolio project 02 (work in progress, milestone 4 of 5). Leads from ads answer nine quick questions; renters asking for a new system and homes outside the service area get a polite exit; everyone else is scored 0–100 and sent to booking.

Demo client "Peak Comfort HVAC" is fictional. All data is demo data.

- Requirements: [`docs/02-hvac-survey-FRD.pdf`](docs/02-hvac-survey-FRD.pdf)
- Plan: [`PLAN.md`](PLAN.md) · Engine check: [`docs/m1-engine-check.md`](docs/m1-engine-check.md)

## Built on
- **[Formbricks](https://github.com/formbricks/formbricks) survey engine** `@formbricks/surveys` 1.99.0, MIT, used unchanged (`pb_public/vendor/formbricks-surveys/`). The Formbricks app (AGPLv3) is not used or copied.
- **[PocketBase](https://github.com/pocketbase/pocketbase)** 0.40.6, MIT: database, API and admin.

## Run (Windows)
```powershell
copy .env.example .env         # once, then set HANDOFF_SECRET
.\scripts\get-pocketbase.ps1   # once
.\scripts\run-pb.ps1           # survey: http://127.0.0.1:8100/  (add ?src=ad, website or text)
npm test                       # 13 unit + 19 end-to-end tests (throwaway server on port 8102)
```

## How it works
- `pb_hooks/lib/definition.js`: the survey, defined once in the Formbricks engine format. The page loads it from `/api/survey/definition`.
- `pb_public/survey.js`: renders questions 1 to 8 with the engine, saves each answer as it's given, shows question 9 (contact details) and the endings.
- `pb_hooks/lib/rules.js`: validation, not-a-fit stops and scoring (pure functions, unit tested).
- `pb_hooks/lib/survey.js`: the public API. The server alone decides stops, score and outcome.
- `pb_hooks/lib/handoff.js`: hands Hot/Warm leads to [project 01](https://github.com/xschaudhry/speed-to-lead-nurture) for the instant text and Cold ones for follow-ups only (`HANDOFF_SECRET` in `.env`, same value as project 01's `WEBHOOK_SECRET`). Failures are retried every 2 minutes.
- `pb_public/book.html`: booking placeholder with demo times until project 03 adds the real calendar.
- Owner pages (sign in with the PocketBase admin account): `insights.html` (KPIs and drop-off per question, numbers from `pb_hooks/lib/insights.js`), `responses.html` (filter by tier, every answer, score breakdown, CSV export), `scoring.html`, `area.html`, `settings.html`.

Licence: MIT.
