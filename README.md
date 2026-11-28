# 9-question HVAC qualifying survey

**Every lead from an ad answers nine quick, tap-to-answer questions on their phone. Renters asking for a new system and homes outside the service area get a polite exit; everyone else is scored 0–100 by the server and sent straight to booking, and the owner sees where people drop off.**

Built on the **[Formbricks](https://github.com/formbricks/formbricks) survey engine** (MIT) and a small **PocketBase** store. The engine renders the questions and the branching. The store saves every answer the moment it's given (so stopped surveys still count), checks the service area, scores the lead and decides the ending. Hot and Warm leads are handed to [project 01 (speed-to-lead)](https://github.com/xschaudhry/speed-to-lead-nurture) for an instant text and get a booking link to [project 03](https://github.com/xschaudhry/booking-reminders) (real free times from the techs' calendars, answers attached); Cold leads get project 01's follow-ups only.

Built by TRXmode AI Systems as portfolio project 02 of 10. It's a working demo of the survey step of our *Booked Jobs System* offer for service businesses. **All data is demo data:** "Peak Comfort HVAC" is a fictional company and the phone numbers use the reserved 555-01xx range.

![Survey insights](screenshots/insights-desktop.png)

| Question 1 (phone) | ZIP check | Qualified | Not a fit (renter) |
|---|---|---|---|
| ![Question 1](screenshots/survey-q1.png) | ![ZIP check](screenshots/survey-zip.png) | ![Qualified](screenshots/end-qualified.png) | ![Not a fit](screenshots/end-renter.png) |

Demo video: [`docs/demo.mp4`](docs/demo.mp4) · Requirements: [`docs/02-hvac-survey-FRD.pdf`](docs/02-hvac-survey-FRD.pdf) · Case study: [`docs/02-hvac-survey-case-study.pdf`](docs/02-hvac-survey-case-study.pdf) · Quality notes: [`docs/quality.md`](docs/quality.md)

## How it works
```mermaid
flowchart LR
  A[Ad, website or text link] --> S[Survey page<br/>Formbricks engine]
  S -->|each answer| P[(Survey store<br/>PocketBase)]
  P -->|renter + new system<br/>or out of area| N[Polite exit, no texts]
  S --> C[Question 9: contact]
  C --> P
  P -->|score 0-100| T{Tier}
  T -->|Hot / Warm| B[Booking page] & H[Project 01: instant text]
  T -->|Cold| F[Project 01: follow-ups only]
  P --> O[Owner pages: insights, responses, scoring, area, settings]
```

**The nine questions:** what they need · how soon · own or rent · ZIP · home type · system age · system type · budget (new system) or symptom (repair) · contact details.

**Rules that matter:**
- **The server decides.** Answers are checked against the survey definition; the score, tier and ending come from the stored answers only. Nothing the browser sends about them is used, and the homeowner never sees their score.
- **Not a fit:** a renter asking for a new system stops after question 3 (the landlord has to request it); renters asking for a repair continue, flagged. A ZIP outside the service area stops after question 4. Neither is ever texted.
- **Score (editable):** urgency up to 30, ownership up to 20, system age up to 20, need up to 20, budget or symptom up to 10. Hot 70+, Warm 40–69, Cold below 40.
- **Hand-off never blocks the homeowner:** 5-second limit, failures retried every 2 minutes, double submits handled once, bots caught by a honeypot.

## Run it (Windows, Node 24+)
```powershell
.\scripts\get-pocketbase.ps1     # PocketBase 0.40.6, SHA-256 checked
copy .env.example .env           # then set HANDOFF_SECRET (same value as project 01's WEBHOOK_SECRET)
.\scripts\run-pb.ps1             # survey store on :8100, with 122 demo responses on first run
```
- **Survey:** http://127.0.0.1:8100/ (add `?src=ad`, `website` or `text` to tag where the lead came from)
- **Owner pages:** http://127.0.0.1:8100/insights.html. Sign in with the PocketBase admin account, which you create at http://127.0.0.1:8100/_/ on first run.
- **Hand-off to project 01:** run project 01 too (`.\scripts\start.ps1` there). Without it the survey still works; hand-offs show as failed and are retried.

The Formbricks engine is already in the repo (`pb_public/vendor/formbricks-surveys/`). `.\scripts\get-formbricks.ps1` re-downloads it from npm and checks its integrity hash.

## Tests
```powershell
npm test            # all 35 (about 5 s)
npm run test:unit   # 13 unit tests: rules, scoring, insights numbers
npm run test:e2e    # 22 end-to-end tests on a throwaway PocketBase: AC-01 to AC-08, hand-off, booking link, owner routes
```

## Project layout
```
pb_hooks/lib/definition.js   the survey, defined once in the Formbricks engine format
pb_hooks/lib/rules.js        validation, not-a-fit stops, scoring (pure, unit tested)
pb_hooks/lib/insights.js     the insights numbers (pure, unit tested)
pb_hooks/lib/survey.js       public survey API: start, answer, contact, booking lookup
pb_hooks/lib/handoff.js      hand-off to project 01, with retries
pb_hooks/lib/bookinglink.js  "Pick a time": a booking link from project 03 (BOOKING_API, BOOKING_SECRET)
pb_hooks/survey.pb.js        routes and the retry job
pb_migrations/               schema, demo config, 122 demo responses, rate limits
pb_public/                   survey page, demo booking page (fallback), owner pages, vendored engine
tests/                       unit + end-to-end tests
docs/                        FRD, mockups, engine check, quality notes, demo video, case study
```

## Credits
- **[Formbricks](https://github.com/formbricks/formbricks)** survey engine `@formbricks/surveys` 1.99.0 by Formbricks GmbH, MIT (`pb_public/vendor/formbricks-surveys/LICENSE`), used unchanged to render the questions and branching. The Formbricks app itself (AGPLv3) isn't used or copied. How we checked the engine: [`docs/m1-engine-check.md`](docs/m1-engine-check.md).
- **[PocketBase](https://github.com/pocketbase/pocketbase)** by Gani Georgiev and contributors, MIT (`bin/POCKETBASE-LICENSE.md`), used as the survey store.
- **Design references:** original designs. Layout patterns were studied from Dribbble multistep-quiz, survey-app and survey-analytics shots, credited in the FRD. Nothing was copied.

## Known limits
Without project 03 connected, "Pick a time" falls back to a demo booking page whose link carries the response token (it can't change a finished response). Anyone can start a survey, limited to 300 requests a minute per address; a busy deployment should add a CAPTCHA. The hand-off uses a shared secret, not a signature. Details: [`docs/quality.md`](docs/quality.md).

## Licence
MIT for our code (see `LICENSE`). Formbricks' survey engine and PocketBase keep their own MIT licences.
