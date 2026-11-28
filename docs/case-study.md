# 9-question HVAC qualifying survey

*Built a qualifying survey for home-service businesses so every lead from an ad answers nine quick questions, poor fits get a polite exit, and good leads are scored and sent to booking and to an instant text. Used the Formbricks survey engine, a PocketBase store and plain HTML/CSS. Result: a working, tested demo in which a Hot lead finishing the survey got the speed-to-lead text 0.5 seconds later (demo mode, demo data), with 34 automated tests passing.*

Live: not deployed yet · Code: github.com/xschaudhry/hvac-qualifying-survey (MIT, once published) · Demo video: `docs/demo.mp4` (51 sec)
Built on: [Formbricks](https://github.com/formbricks/formbricks) survey engine (MIT) and PocketBase (MIT), credited · TRXmode offer: Booked Jobs System, the survey step ($500 Proof Week build fee, trxmode.com checked 28 Nov 2026; $997/mo listed on 27 Nov)

![Survey insights](../screenshots/insights-desktop.png)

## 1. Context
HVAC companies pay for leads from Facebook and Google ads, and many of those leads can't become jobs: renters who can't approve a new system, homes outside the area the techs cover, people just browsing. The office calls every one of them, and the good leads wait in the same queue as the poor ones.

This is portfolio project 2 of 10 at TRXmode AI Systems. It sits in front of project 1 (speed-to-lead): the survey decides who is worth an instant text, and project 1 sends it. The demo client, "Peak Comfort HVAC", is fictional.

## 2. Problem
- **Calling every lead wastes the office's time.** Renters asking for a new system and out-of-area homes can't be booked.
- **No priority.** A homeowner with no heat today waits behind someone planning a tune-up next year.
- **Long forms lose people,** and the owner can't see where.
- **Leads that look qualified still go cold** if nobody answers them fast.

## 3. Our role
**What we built (our own work):**
- The survey definition, in the Formbricks engine's format, with branching (question 8 follows question 1)
- The survey page: tap-to-answer, live service-area check, our own contact step and the four endings
- The survey store: answers saved as they're given, not-a-fit rules, server-side scoring, the hand-off to project 1 with retries
- The booking placeholder and five owner pages: insights, responses, questions & scoring, service area, settings
- 34 automated tests
- The FRD and the screen designs

**What came from open source:** the Formbricks survey engine (`@formbricks/surveys`, MIT) renders the questions and runs the jump rules, unchanged. PocketBase provides the database, API, admin and rate limiter. The Formbricks app itself (AGPLv3) wasn't used.

**Tools:** AI-assisted development with Claude Code. Dribbble shots studied for layout patterns, credited. Edge and Playwright for screenshots, the video and browser checks. Node's test runner.

## 4. Process
1. **Requirements first.** The FRD came before any code: 16 requirements, 7 business rules, 8 acceptance tests and approved mockups.
2. **Proving the engine first.** The engine package has no documentation and Docker wasn't available, so milestone 1 checked it in a day: render, a jump rule, saving every answer. It passed, so the plan to embed the engine stood.
3. **Five milestones:** engine check → survey and scoring → routing and hand-off → owner pages → quality. Each one was tested on throwaway servers and committed separately.

**Decisions and trade-offs**
- **Embed the MIT engine, not the whole Formbricks app.** It gives real Formbricks rendering and branching without Docker or AGPL code. *Trade-off:* no drag-and-drop survey builder; the survey is a definition file in the repo.
- **The server decides, not the browser.** Answers are checked against the definition, and the score, tier and ending come from the stored answers. *Trade-off:* every answer is a request, so a slow connection matters. It's mitigated with one retry and recovery at question 9.
- **Branching the engine can't express.** Its rules only see the current answer, but question 8 depends on question 1. The page puts the matching question-8 variant after question 7. *Trade-off:* a small page-side rule outside the definition, covered by tests.
- **The hand-off never blocks the homeowner.** A 5-second limit, failures recorded and retried every 2 minutes, double submits handled once. *Trade-off:* a lead whose hand-off fails waits up to 2 minutes for their text.

## 5. Solution
- **Survey:** nine questions, one per screen; 51 seconds in the demo video.
- **Not a fit:** a renter asking for a new system stops after question 3; renters asking for repairs continue, flagged. An out-of-area ZIP stops after question 4. Neither is texted.
- **Scoring:** 0–100 from urgency, ownership, system age, need, and budget or symptom. Hot 70+, Warm 40–69, Cold below 40, all editable.
- **Routing:** Hot and Warm see a booking page and are handed to project 1 for an instant text. Cold leads get project 1's follow-ups only.
- **Owner pages:**
  - Insights: completion, drop-off per question, not a fit by reason, lead sources.
  - Responses: every answer and the score breakdown, plus CSV export.
  - Editable scoring, service area and settings.

## 6. Result
All figures come from a local laptop: project 1 in demo mode (messages logged, not sent) and generated demo responses. There are no real leads.

| What | Result |
|---|---|
| Hot lead finishes the survey → project 1's instant text logged | **0.5 s**, live run with both projects connected |
| Cold lead → follow-ups only, no booking text | confirmed live: lead stored in project 1's follow-up stage, 0 messages |
| Renter asking for a new system / out-of-area ZIP | stopped after question 3 / 4, never handed off |
| Automated tests | **34 / 34 pass** (13 unit, 21 end-to-end); project 1 still **22 / 22** after its survey changes |
| Insights numbers | match a hand count for 7, 30 and 90 days, including every drop-off bar |
| Code review | **7 issues fixed**, including a double hand-off on double tap and a way for bots to get strangers texted |
| Layout defects found on desktop and phone, fixed | **8**, with no sideways scrolling at 360 px and no console errors |

**Not measured yet:** how many real people finish the survey and where they stop (the insights page shows 122 generated demo responses), whether filtering lowers the office's call time, lead-to-booking rates, and real SMS delivery. These need a pilot with real ad traffic.

## 7. Next steps
- Pilot behind one ad campaign: measure completion, drop-off and booked rate against the plain form.
- Replace the booking placeholder with the real calendar (project 3), and give booking links their own id.
- Add a CAPTCHA or proxy rate limit in front of the public survey, and clean up old stopped responses.
- A question editor for the owner, if clients want to change the questions themselves.
