// Responses (FR-11): list with tier filter and sort, detail with every answer and the score breakdown, CSV export (FR-16).
(() => {
  const { $, el, api, toast, parse, when, resultPill, meter, tel } = PC;
  const TABS = [
    ["all", "All", ""], ["hot", "Hot", "tier = 'hot'"], ["warm", "Warm", "tier = 'warm'"], ["cold", "Cold", "outcome = 'cold'"],
    ["nf", "Not a fit", "outcome = 'not_fit_renter' || outcome = 'not_fit_area'"], ["stopped", "Stopped", "outcome = 'in_progress' || outcome = 'abandoned'"],
  ];
  const QNAME = { q2_urgency: "How urgent", q3_ownership: "Own or rent", q6_age: "System age", q1_need: "What they need", q8_budget: "Budget", q8_symptom: "What it's doing" };
  let tab = "all", sort = "-started_at", page = 1, selected = location.hash.slice(1), def = null, rows = [];

  const filter = () => (TABS.find((t) => t[0] === tab) || TABS[0])[2];

  async function loadTabs() {
    const counts = await Promise.all(TABS.map(([, , f]) => api(`/api/collections/responses/records?perPage=1&fields=id${f ? "&filter=" + encodeURIComponent(f) : ""}`).then((r) => r.totalItems)));
    $("#tabs").replaceChildren(...TABS.map(([id, name], i) => el("button", { class: id === tab ? "on" : "", "aria-pressed": id === tab ? "true" : "false",
      onclick: () => { tab = id; page = 1; loadTabs(); loadList(); } }, `${name} ${counts[i]}`)));
  }

  async function loadList(append) {
    const f = filter();
    const r = await api(`/api/collections/responses/records?perPage=25&page=${page}&sort=${sort},-started_at${f ? "&filter=" + encodeURIComponent(f) : ""}`);
    rows = append ? rows.concat(r.items) : r.items;
    const trs = rows.map((x) => { const tr = RC.row(x, (it) => select(it.id)); if (x.id === selected) tr.classList.add("sel"); return tr; });
    $("#rows").replaceChildren(...(trs.length ? trs : [el("tr", {}, el("td", { colspan: 5, class: "empty" }, "No responses here yet."))]));
    $("#more").hidden = r.page >= r.totalPages;
  }

  async function select(id) {
    selected = id;
    history.replaceState(null, "", "#" + id);
    for (const tr of document.querySelectorAll("#rows tr")) tr.classList.toggle("sel", tr.dataset.id === id);
    const r = await api(`/api/collections/responses/records/${id}`);
    def = def || (await api("/api/survey/definition"));
    renderDetail(r);
  }

  function qa(r) {
    const a = RC.answers(r);
    const qs = def.survey.questions;
    const q8 = a.q1_need === "New system" ? "q8_budget" : "q8_symptom";
    const order = ["q1_need", "q2_urgency", "q3_ownership", "q4_zip", "q5_home", "q6_age", "q7_system", q8];
    const items = order.map((id, i) => {
      const q = qs.find((x) => x.id === id);
      const v = a[id];
      return el("li", { class: v === undefined ? "missing" : "" }, el("span", {}, "Q" + (i + 1)),
        el("div", {}, el("small", {}, q ? q.headline : id), el("b", {}, v === undefined ? "not answered" : id === "q4_zip" && r.area ? `${v} · ${r.area}` : v)));
    });
    const contact = r.answered_count >= 9;
    items.push(el("li", { class: contact ? "" : "missing" }, el("span", {}, "Q9"),
      el("div", {}, el("small", {}, "Contact details"), el("b", {}, contact ? [r.name, tel(r.phone), r.email].filter(Boolean).join(" · ") : "not given"))));
    return el("ol", { class: "qa" }, items);
  }

  function breakdown(r) {
    const parts = Array.isArray(r.score_breakdown) ? r.score_breakdown : [];
    if (!parts.length) return null;
    return el("div", { class: "bd" }, el("table", {},
      parts.map((p) => el("tr", {}, el("td", {}, QNAME[p.question] || p.question, el("span", { class: "none" }, p.answer ? ` · ${p.answer}` : " · not answered")), el("td", {}, `+${p.points}`))),
      el("tr", { class: "tot" }, el("td", {}, "Score (0–100)"), el("td", {}, r.score))));
  }

  function handoff(r) {
    if (!(r.outcome === "qualified" || r.outcome === "cold")) return "–";
    const label = { sent: "Sent to speed-to-lead", failed: "Failed", off: "Off in settings", pending: "Pending", skipped: "Not handed off" }[r.handoff_status] || "–";
    const out = [label + (r.handed_off_at ? " · " + when(parse(r.handed_off_at)) : "")];
    if (r.handoff_status === "failed") {
      out.push(el("small", {}, r.handoff_error || ""), el("button", { class: "act", style: "margin-top:6px", onclick: async (e) => {
        e.target.disabled = true;
        try { const x = await api("/api/survey/admin/handoff-retry", { method: "POST", body: "{}" }); toast(`Retried ${x.tried}, sent ${x.sent}.`); select(r.id); loadList(); }
        catch (err) { toast(err.message); e.target.disabled = false; }
      } }, "Retry hand-offs now"));
    }
    return out;
  }

  function renderDetail(r) {
    const flags = Array.isArray(r.flags) ? r.flags : [];
    $("#detail").replaceChildren(
      el("div", { class: "top" },
        el("div", {}, el("h3", {}, r.name || "No name yet"), el("p", {}, `Started ${when(parse(r.started_at))} · from ${RC.SRC[r.source] || r.source || "–"}`),
          flags.includes("landlord_approval") ? el("span", { class: "flag" }, "Renter: landlord approval may be needed") : null),
        el("div", {}, r.outcome === "qualified" || r.outcome === "cold" ? meter(r.score, r.tier) : null, " ", resultPill(r))),
      qa(r), breakdown(r),
      el("div", { class: "facts" },
        el("div", {}, el("small", {}, "Mobile"), r.phone ? el("a", { class: "tel", href: "tel:" + r.phone }, tel(r.phone)) : el("b", {}, "–")),
        el("div", {}, el("small", {}, "Texting consent"), el("b", {}, r.phone ? (r.sms_consent ? "Yes" : "No: call or email") : "–")),
        el("div", {}, el("small", {}, "Time to finish"), el("b", {}, r.finished_at ? `${r.duration_s} s` : "Didn't finish")),
        el("div", {}, el("small", {}, "Hand-off to project 01"), el("b", {}, handoff(r)))));
  }

  // FR-16: CSV of the current filter (up to 500 rows).
  $("#csv").addEventListener("click", async () => {
    const f = filter();
    const r = await api(`/api/collections/responses/records?perPage=500&sort=${sort}${f ? "&filter=" + encodeURIComponent(f) : ""}`);
    const cols = ["started_at", "finished_at", "outcome", "tier", "score", "name", "phone", "email", "sms_consent", "zip", "area", "source",
      "q1_need", "q2_urgency", "q3_ownership", "q5_home", "q6_age", "q7_system", "q8", "handoff_status"];
    const esc = (v) => { const s = v == null ? "" : String(v); return /[",\n]/.test(s) || /^[=+\-@]/.test(s) ? '"' + s.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""') + '"' : s; };
    const lines = [cols.join(",")].concat(r.items.map((x) => {
      const a = RC.answers(x);
      return cols.map((c) => esc(c.startsWith("q") ? (c === "q8" ? a.q8_budget || a.q8_symptom : a[c]) : c === "phone" ? tel(x.phone) : x[c])).join(",");
    }));
    const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
    const link = el("a", { href: url, download: `survey-responses-${new Date().toISOString().slice(0, 10)}.csv` });
    document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast(`Exported ${r.items.length} responses.`);
  });
  $("#sort").addEventListener("change", (e) => { sort = e.target.value; page = 1; loadList(); });
  $("#more").addEventListener("click", () => { page++; loadList(true); });

  PC.boot("responses", async () => {
    await Promise.all([loadTabs(), loadList()]);
    if (selected) select(selected).catch(() => {});
  });
})();
