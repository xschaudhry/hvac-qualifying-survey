# M1 engine check: Formbricks survey engine (`@formbricks/surveys` 1.99.0, MIT)

Date: 28 Nov 2026 · Result: **pass**, decision D-1 option A stands (no fallback needed).
Test page: `pb_public/spike.html` (test only, in commit c5dd81b; replaced by the real survey page in M2, with screenshots in `screenshots/m2-*.png`).

## What was tested
Ran on a throwaway PocketBase server (port 8101, separate data folder) and driven by Playwright in Edge at 390 px.

| Path | Questions shown | Saves | Stored answers |
|---|---|---|---|
| Repair: AC not cooling → Today → symptom → ZIP | Q1, Q2, **symptom**, ZIP | 4 × 200 | all 4, finished_at + duration set |
| New system → This week → budget → ZIP | Q1, Q2, **budget**, ZIP | 4 × 200 | all 4, finished_at + duration set |
| Something else | Q1 only (logic jump to end) | 1 × 200 | 1, finished |
| Back button after Q1 | Q2 → back to Q1 | n/a | n/a |

No console errors on any path.

## What we learned about the engine (no README, read from the bundle)
- **API:** `window.formbricksSurveys.renderSurveyInline({ survey, containerId, brandColor, isBrandingEnabled, activeQuestionId, onDisplay, onResponse, onFinished, prefillResponseData })`.
- **Survey format (v1):** labels are plain strings; questions have `id`, `type`, `headline`, `subheader`, `required`, `choices: [{id,label}]`, `logic: [{condition, value, destination}]`; one `thankYouCard`, no multiple endings.
- **`onResponse({ data, ttc, finished })`** fires once per question with `{ [questionId]: answer }`. Text questions also send `inputType` (ignored by the store).
- **Logic only sees the current question's answer.** Question 8 depends on question 1, so the page sets the jump rule on the question before 8 once question 1 is answered, and re-renders.
- **Re-rendering resets to question 1** unless `activeQuestionId` is passed. Found in testing and fixed.
- **Endings are ours:** the thank-you card stays off; the page shows its own result screen (FR-07) after the server scores the response.
- **Recall** (`recall:` in headlines) is supported, useful for "Thanks, Maria" text.
- The engine makes no network calls of its own (cal.com only for the calendar question type, not used).

## Carried into M2
1. Not-a-fit stops (BR-02 renter + new system, BR-03 out of area) are decided by the server on each save; the page ends the survey when told.
2. Choices need a "Next" tap; the mockup's tap-to-continue needs a small helper or stays as is.
3. The option list scrolls inside a fixed height on a phone (5th choice cut off at 390 × 844). Theme and sizing via the engine's CSS variables.
4. The store currently only saves answers. Scoring, tiers and outcome arrive in M2.
