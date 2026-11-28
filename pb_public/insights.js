// Survey insights (S4, FR-10). Numbers come from /api/survey/admin/insights (definitions in pb_hooks/lib/insights.js).
(() => {
  const { $, el, api } = PC;
  let days = 30;
  const pct = (x) => (x == null ? "–" : Math.round(x * 100) + "%");
  const delta = (now, before, unit) => {
    const d = now - before;
    return el("em", { class: d < 0 ? "dn" : d === 0 ? "flat" : "" }, d === 0 ? `same as previous ${days} days` : `${d > 0 ? "+" : ""}${d}${unit || ""} vs previous ${days} days`);
  };

  async function load() {
    for (const b of document.querySelectorAll(".head .range button")) b.classList.toggle("on", Number(b.dataset.days) === days);
    const s = await api(`/api/survey/admin/insights?days=${days}`);
    const tiles = [
      ["Qualified leads", s.qualified, el("em", {}, `Hot ${s.hot} · Warm ${s.warm} · sent to booking`), true],
      ["Started", s.started, delta(s.started, s.prev.started)],
      ["Completed", pct(s.completed_pct), el("em", { class: "flat" }, `${s.completed} of ${s.started}`)],
      ["Not a fit", s.not_fit, el("em", { class: "flat" }, `renters ${s.not_fit_renter} · out of area ${s.not_fit_area}`)],
      ["Median time", s.median_s == null ? "–" : Math.round(s.median_s) + " s", el("em", { class: "flat" }, "to finish 9 questions")],
    ];
    $("#kpis").replaceChildren(...tiles.map(([k, v, d, hl]) => el("div", { class: "k" + (hl ? " hl" : "") }, el("small", {}, k), el("div", { class: "v" }, v), d)));

    const top = Math.max(1, s.funnel[0].answered);
    const big = s.biggest_drop && s.biggest_drop.step;
    $("#fun").replaceChildren(...s.funnel.map((f) => el("div", { class: "fr" + (f.step === big ? " drop" : "") },
      el("span", {}, `${f.step} · ${f.label}`),
      el("div", { class: "bar", role: "img", "aria-label": `${f.answered} answered question ${f.step}` }, el("b", { style: `width:${(f.answered / top) * 100}%` })),
      el("span", { class: "n" }, f.answered, f.dropped ? el("small", {}, `−${f.dropped} here`) : null))));
    $("#legend").textContent = (s.biggest_drop ? `Biggest drop: ${s.biggest_drop.label.toLowerCase()} (${s.biggest_drop.dropped} stopped there). ` : "")
      + "Not-a-fit answers end the survey early on purpose and aren't counted as drop-offs.";
    const SRC = RC.SRC;
    $("#srcs").replaceChildren(...Object.keys(s.sources).map((k) => el("span", {}, el("b", {}, s.sources[k].started), `from ${SRC[k] || k} · ${s.sources[k].qualified} qualified`)));

    const from = s.from.replace("T", " ");
    const r = await api(`/api/collections/responses/records?perPage=8&sort=-started_at&filter=${encodeURIComponent(`started_at >= '${from}'`)}`);
    $("#latest").replaceChildren(...(r.items.length ? r.items.map((x) => RC.row(x, (it) => { location.href = "responses.html#" + it.id; }))
      : [el("tr", {}, el("td", { colspan: 5, class: "empty" }, "No responses in this period yet."))]));
  }

  for (const b of document.querySelectorAll(".head .range button")) b.addEventListener("click", () => { days = Number(b.dataset.days); load().catch((e) => PC.toast(e.message)); });
  PC.boot("insights", load);
})();
