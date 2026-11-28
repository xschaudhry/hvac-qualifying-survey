// Shared by the insights and responses pages: how one response is described in a table row.
window.RC = (() => {
  const { el, resultPill, meter, parse, ago } = PC;
  const SRC = { ad: "Ad", website: "Website", text: "Text link", other: "Other" };
  const SHORT_NEED = { "AC not cooling": "AC not cooling", "No heat": "No heat", "New system": "New system", "Tune-up or maintenance": "Tune-up", "Something else": "Something else" };

  const answers = (r) => (r.answers && typeof r.answers === "object" ? r.answers : {});
  function needs(r) {
    const a = answers(r);
    return [SHORT_NEED[a.q1_need] || a.q1_need, a.q2_urgency && a.q2_urgency.toLowerCase()].filter(Boolean).join(" · ") || "–";
  }
  function sub(r) {
    const a = answers(r);
    const own = { Own: "owns", Rent: "rents", "Buying it now": "buying" }[a.q3_ownership];
    return [r.zip, own, a.q6_age && a.q6_age.replace(" years", " yrs")].filter(Boolean).join(" · ");
  }
  // What happens next, in the owner's words.
  function next(r) {
    if (r.outcome === "qualified" || r.outcome === "cold") {
      if (r.handoff_status === "failed") return ["Hand-off failed: call them", true];
      if (r.handoff_status === "sent") return [r.outcome === "cold" ? "Follow-ups (project 01)" : "Speed-to-lead text sent", false];
      if (r.handoff_status === "off") return ["Call them (hand-off off)", false];
      return ["Hand-off pending", false];
    }
    if (r.outcome === "not_fit_renter") return ["Polite exit, no texts", false];
    if (r.outcome === "not_fit_area") return ["Referral message", false];
    return ["No contact given", false];
  }
  function row(r, onclick) {
    const [nx, warn] = next(r);
    return el("tr", onclick ? { tabindex: 0, "data-id": r.id, onclick: () => onclick(r), onkeydown: (e) => { if (e.key === "Enter") onclick(r); } } : {},
      el("td", { class: "who" }, r.name || el("span", { class: "none" }, "No name yet"), el("small", {}, [sub(r), ago(parse(r.started_at))].filter(Boolean).join(" · "))),
      el("td", {}, needs(r)),
      el("td", {}, r.outcome === "qualified" || r.outcome === "cold" ? meter(r.score, r.tier) : el("span", { class: "none" }, "–")),
      el("td", {}, resultPill(r)),
      el("td", { class: "next" + (warn ? " warn" : "") }, nx));
  }
  return { SRC, answers, needs, sub, next, row };
})();
