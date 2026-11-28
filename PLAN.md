# Project 02 plan: 9-question HVAC qualifying survey

Status: FRD approved 28 Nov 2026 (defaults D-1 to D-5). M1 done 28 Nov: engine check passed, see `docs/m1-engine-check.md`. M2 done 28 Nov: AC-01 to AC-06 pass (API tests + browser walkthrough). M3 done 28 Nov: AC-07 passes live with project 01 running (instant text 0.5 s after the survey). M4 done 28 Nov: AC-08 passes (insights match a hand count for 7/30/90 days; all pages at 1440 px and 360 px, no console errors).
FRD: `docs/02-hvac-survey-FRD.pdf` (source `docs/FRD.html`, mockups in `docs/mockups/`).

| Milestone | Delivers | Done when |
|---|---|---|
| M1 Setup + engine check | PocketBase store; `@formbricks/surveys` renders a 2-question test survey with one logic jump and reports answers | Works within a day, or fall back to own engine (D-1 C) |
| M2 Survey + rules | 9-question definition, branching, partial saves, service-area check, server scoring, endings, seed | AC-01 to AC-06 pass |
| M3 Routing + hand-off | Result screens, booking placeholder, hand-off to project 01 intake | AC-07 passes |
| M4 Owner pages | Insights, responses, service area, scoring, settings | AC-08 passes, desktop + phone screenshots |
| M5 Quality + publish | Tests, review, README, video, case study, portfolio, CV, LinkedIn | Checklist stages 3 to 7 ticked |

Open decisions: D-1 to D-5 (see FRD section 13).
Engine: `@formbricks/surveys` 1.99.0 vendored in `pb_public/vendor/` (MIT, integrity checked).
