# Quality notes: project 02

## Tests (`npm test`)
- **Unit, 13 tests** (`tests/rules.test.js`, `tests/insights.test.js`): the survey definition (ids, both question-8 variants), scoring answers that exist in the survey, answer validation, the renter and service-area rules, scores and tiers (BR-01, BR-04), the question-8 variant that counts, owner-edited points and cut-offs, contact cleaning, and the insights numbers: KPIs, drop-off per step, sources, empty periods.
- **End to end, 21 tests** (`tests/e2e.test.js`): a real PocketBase on a throwaway folder plus a stand-in for project 01's webhook. They cover AC-01 to AC-08 through the public API, plus: the hand-off payload, retries and the off switch, the booking lookup, owner-only routes, scoring and service-area changes taking effect, double submits and the honeypot. About 4 seconds.
- **Browser walkthroughs** (Playwright, Edge): every path through the survey at 390 px; Back and changing question 1; the booking page; all 5 owner pages at 1440 px and 360 px.
- **Live hand-off** (AC-07): the survey connected to project 01's real n8n and lead store. A Hot lead got project 01's instant text **0.5 s** after finishing; a Cold lead went into follow-ups with no messages; a renter created nothing.
- **Clean install:** a fresh clone passes all 34 tests (28 Nov 2026).
- Last run 28 Nov 2026: 34 passed, 0 failed. Project 01 after its survey changes: 22 passed, 0 failed.

## Code review (28 Nov 2026)
| # | Finding | Severity | Fix |
|---|---|---|---|
| R1 | Two "See my options" taps at once could both pass the "still in progress" check, so the lead was scored and handed off twice | Bug | Answers and the contact step read, change and save inside one transaction; the hand-off HTTP call runs after it, so it never holds the database lock |
| R2 | The contact card had no bot trap, and qualified leads now trigger a real text from project 01: a bot could get a stranger texted | Risk | Hidden honeypot field, like project 01's form; a filled one looks like success but is never handed off |
| R3 | A dropped answer save left the homeowner stuck at question 9 with "answer the earlier questions first" | Bug | A failed save retries once; if an answer is still missing, the page goes back to that question |
| R4 | The endings code was four copies of the same branching (messiest file) | Refactor | One table entry per outcome in `pb_public/survey.js` |
| R5 | Answers were read back from PocketBase as raw bytes, so every save after the first failed | Bug (found in M1) | Read the JSON field as a string and parse it |
| R6 | The engine jumped back to question 1 when its questions changed | Bug (found in M1) | Fresh mount at the right question (`activeQuestionId`) |
| R7 | The rate limit (120 a minute per address) was too tight: one survey is about 15 requests, and an office or phone network shares one address | Risk (found in M3) | 300 a minute on the survey routes |

Known limits, accepted for the demo:
- **The booking link carries the response token.** A finished response can't be changed with it (409), and the booking lookup returns only the first name and need. When project 03 sends people to an outside calendar, use a separate booking id so the token never reaches another site.
- **Anyone can start responses**, limited to 300 requests a minute per address. A busy public deployment should add a CAPTCHA or a proxy rate limit in front of `/api/survey/start`, and clear stopped responses older than 90 days.
- **The hand-off uses a shared secret in a header**, not a signature. A hand-off that times out after project 01 already received it is retried; project 01 merges repeats from the same phone within 24 hours, so no second text goes out.
- **Two booking prompts:** a Hot lead sees the survey's booking page, and project 01's instant text also offers two times. Project 03's calendar should make these one.
- **Engine 1.99 has no multi-field question**, so question 9 is the page's own card in the same style. Newer Formbricks versions have a contact-info question.
- **With the approved scoring, Cold is rare:** an owner who finishes all 9 questions scores at least 30. Only 4 of the 122 demo responses are Cold.

## Desktop + mobile defects (found in screenshots, all fixed)
| # | Where | Defect | Fix |
|---|---|---|---|
| D1 | Survey, phone | The 5th answer was cut off inside a short scrolling box (the engine's 33vh limit) | All answers shown |
| D2 | Survey | Question headings were small and indented compared with the mockup | Engine themed: 23 px headings, full-width tiles |
| D3 | Contact card | Error messages stayed after the field was fixed | They clear on edit; a quick check runs before sending |
| D4 | Booking page | "Book monday", "about ac not cooling" | Day names kept; plain wording ("about your AC") |
| D5 | Insights | Drop-off bars were centred (a chart style from project 01 leaked in) | Bars start from the left |
| D6 | Responses | "Export CSV" didn't look like a button | Outlined button |
| D7 | Responses, phone | The selected row showed patchy grey blocks | Whole-row highlight |
| D8 | Service area | A duplicate ZIP sent a request that failed | Caught before sending |

Checked at 1440×900, 390×844 and 360×780 in Edge: no horizontal overflow, no console errors.
