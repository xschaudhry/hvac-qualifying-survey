// The survey, defined once (FR-01), in the Formbricks survey-engine format (v1: plain-string labels).
// The page renders it with the engine; the server uses it to validate answers.
// Question 9 (contact details) is not here: engine 1.99 has no multi-field question, so the page
// shows its own contact card in the same style and posts it to /api/survey/contact.

const choices = (prefix, labels) => labels.map((label, i) => ({ id: prefix + (i + 1), label }));
const mc = (id, headline, labels, extra) =>
  Object.assign({ id, type: "multipleChoiceSingle", required: true, headline, choices: choices(id.slice(0, 3) + "c", labels) }, extra || {});

const QUESTIONS = [
  mc("q1_need", "What do you need help with?", ["AC not cooling", "No heat", "New system", "Tune-up or maintenance", "Something else"],
    { subheader: "Takes about a minute. Tap one." }),
  mc("q2_urgency", "How soon do you need it?", ["Today", "This week", "This month", "Just planning"]),
  mc("q3_ownership", "Do you own or rent the home?", ["Own", "Rent", "Buying it now"]),
  { id: "q4_zip", type: "openText", required: true, inputType: "text", headline: "What's the ZIP code of the home?",
    subheader: "So we know a tech can get to you.", placeholder: "e.g. 48202", longAnswer: false },
  mc("q5_home", "What type of home is it?", ["Single-family", "Townhouse", "Condo or apartment", "Mobile home"]),
  mc("q6_age", "How old is the system?", ["Under 5 years", "5–10 years", "10–15 years", "Over 15 years", "Not sure"]),
  mc("q7_system", "What kind of system is it?", ["Gas furnace + AC", "Heat pump", "Electric", "Boiler", "Not sure"]),
  // Both question-8 variants. The page puts the one matching question 1 straight after question 7
  // (budget for "New system", symptom otherwise); either one ends the engine part of the survey.
  mc("q8_symptom", "What's it doing?", ["Not turning on", "Running but not cooling or heating", "Strange noise or smell", "Leaking", "Other"],
    { logic: [{ condition: "submitted", destination: "end" }] }),
  mc("q8_budget", "What budget range are you thinking?", ["Under $6k", "$6–10k", "$10–15k", "Over $15k", "Not sure yet"],
    { logic: [{ condition: "submitted", destination: "end" }] }),
];

// The nine steps as the owner sees them (drop-off funnel, FR-10). Both question-8 variants count as step 8.
const STEPS = [
  { key: "q1_need", label: "What you need" }, { key: "q2_urgency", label: "How urgent" },
  { key: "q3_ownership", label: "Own or rent" }, { key: "q4_zip", label: "ZIP code" },
  { key: "q5_home", label: "Type of home" }, { key: "q6_age", label: "System age" },
  { key: "q7_system", label: "System type" }, { key: "q8", label: "Budget or symptom" },
  { key: "q9_contact", label: "Contact details" },
];

function survey() {
  return {
    id: "peak-comfort-qualifying", name: "HVAC qualifying survey", type: "link", status: "inProgress",
    welcomeCard: { enabled: false }, thankYouCard: { enabled: false }, hiddenFields: { enabled: false },
    styling: { hideProgressBar: false }, redirectUrl: null,
    questions: JSON.parse(JSON.stringify(QUESTIONS)),
  };
}

module.exports = { QUESTIONS, STEPS, survey };
