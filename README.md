# 9-question HVAC qualifying survey

TRXmode portfolio project 02 (work in progress, milestone 1 of 5). Leads from ads answer nine quick questions; renters asking for a new system and homes outside the service area get a polite exit; everyone else is scored 0–100 and sent to booking.

Demo client "Peak Comfort HVAC" is fictional. All data is demo data.

- Requirements: [`docs/02-hvac-survey-FRD.pdf`](docs/02-hvac-survey-FRD.pdf)
- Plan: [`PLAN.md`](PLAN.md) · Engine check: [`docs/m1-engine-check.md`](docs/m1-engine-check.md)

## Built on
- **[Formbricks](https://github.com/formbricks/formbricks) survey engine** `@formbricks/surveys` 1.99.0, MIT, used unchanged (`pb_public/vendor/formbricks-surveys/`). The Formbricks app (AGPLv3) is not used or copied.
- **[PocketBase](https://github.com/pocketbase/pocketbase)** 0.40.6, MIT: database, API and admin.

## Run (Windows)
```powershell
.\scripts\get-pocketbase.ps1   # once
.\scripts\run-pb.ps1           # http://127.0.0.1:8100/spike.html
```

Licence: MIT.
