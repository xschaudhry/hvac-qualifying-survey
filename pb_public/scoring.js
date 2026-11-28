// Questions & scoring (FR-13): points per answer and the tier cut-offs. The questions themselves are fixed
// in pb_hooks/lib/definition.js (shown here read-only, with the not-a-fit rules).
(() => {
  const { $, el, api, toast } = PC;
  const form = $("#form");
  const RULES = {
    q3_ownership: "Rent + New system ends the survey (not a fit). Renters asking for a repair continue, flagged for landlord approval.",
    q4_zip: "A ZIP outside the service area ends the survey (not a fit).",
    q8_symptom: "Shown when question 1 is a repair, tune-up or something else.",
    q8_budget: "Shown when question 1 is \"New system\".",
  };
  let settingsId = "", rows = [], def = null;

  const points = () => { const p = {}; for (const r of rows) { (p[r.question] = p[r.question] || {})[r.answer] = Number(form[`p_${r.id}`].value); } return p; };

  // A worked example so the owner sees what the numbers do.
  function example() {
    const p = points(), hot = Number(form.hot_min.value), warm = Number(form.warm_min.value);
    const a = { q2_urgency: "Today", q3_ownership: "Own", q6_age: "Over 15 years", q1_need: "AC not cooling", q8_symptom: "Not turning on" };
    const parts = Object.keys(a).map((q) => (p[q] && p[q][a[q]]) || 0);
    const total = Math.min(100, parts.reduce((s, x) => s + x, 0));
    const tier = total >= hot ? "Hot" : total >= warm ? "Warm" : "Cold";
    $("#example").textContent = `Example: AC not cooling, today, owner, system over 15 years, not turning on = ${parts.join(" + ")} = ${total} → ${tier}.`;
  }

  function render() {
    const byQ = {};
    for (const r of rows) (byQ[r.question] = byQ[r.question] || []).push(r);
    $("#qlist").replaceChildren(...def.survey.questions.map((q, i) => {
      const n = q.id.startsWith("q8") ? 8 : i + 1;
      const scored = byQ[q.id];
      return el("div", { class: "qcard" },
        el("h3", {}, `${n} · ${q.headline}`, el("small", {}, scored ? "scored" : "not scored")),
        q.choices ? el("div", { class: "opts" }, q.choices.map((c) => {
          const r = (scored || []).find((x) => x.answer === c.label);
          return el("div", { class: "opt" }, el("span", {}, c.label), r ? el("input", { name: `p_${r.id}`, type: "number", min: 0, max: 100, step: 1, value: r.points, "aria-label": `Points for ${c.label}` }) : null);
        })) : el("p", { class: "note" }, "Free answer: 5-digit ZIP."),
        RULES[q.id] ? el("p", { class: "note" }, RULES[q.id]) : null);
    }), el("div", { class: "qcard" }, el("h3", {}, "9 · Where should we send your time options?", el("small", {}, "not scored")),
      el("p", { class: "note" }, "Name, mobile, optional email and texting consent. The score is calculated when this is sent.")));
    example();
  }

  async function load() {
    const [s, sc, d] = await Promise.all([
      api("/api/collections/settings/records?perPage=1"), api("/api/collections/scoring/records?perPage=200&sort=question"), api("/api/survey/definition")]);
    settingsId = s.items[0].id; form.hot_min.value = s.items[0].hot_min; form.warm_min.value = s.items[0].warm_min;
    rows = sc.items; def = d;
    render();
  }

  form.addEventListener("input", () => { $("#err").textContent = ""; example(); });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const hot = Number(form.hot_min.value), warm = Number(form.warm_min.value);
    if (!(hot >= 1 && hot <= 100 && warm >= 0 && warm < hot)) { $("#err").textContent = "Warm must start below Hot (Hot 1–100, Warm 0 or more)."; return; }
    const changed = rows.filter((r) => Number(form[`p_${r.id}`].value) !== r.points);
    if (changed.some((r) => { const v = Number(form[`p_${r.id}`].value); return !(Number.isInteger(v) && v >= 0 && v <= 100); })) {
      $("#err").textContent = "Points must be whole numbers from 0 to 100."; return;
    }
    const btn = $("#save"); btn.disabled = true; btn.textContent = "Saving…";
    try {
      await api(`/api/collections/settings/records/${settingsId}`, { method: "PATCH", body: JSON.stringify({ hot_min: hot, warm_min: warm }) });
      for (const r of changed) {
        const v = Number(form[`p_${r.id}`].value);
        await api(`/api/collections/scoring/records/${r.id}`, { method: "PATCH", body: JSON.stringify({ points: v }) });
        r.points = v;
      }
      toast(`Scoring saved${changed.length ? ` (${changed.length} answer${changed.length > 1 ? "s" : ""} changed)` : ""}. New responses use it.`);
    } catch (err) { $("#err").textContent = err.message; }
    finally { btn.disabled = false; btn.textContent = "Save scoring"; }
  });
  PC.boot("scoring", load);
})();
