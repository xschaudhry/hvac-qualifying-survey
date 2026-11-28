// Settings (FR-14).
(() => {
  const { $, el, api, toast } = PC;
  const form = $("#form");
  const TXT = ["business_name", "business_phone", "booking_url", "handoff_url", "txt_qualified", "txt_cold", "txt_not_fit_renter", "txt_not_fit_area"];
  let id = "";

  async function status() {
    const s = await api("/api/survey/admin/status");
    const kids = [el("span", { class: "pill " + (s.handoff_secret_set ? "p-good" : "p-bad") }, s.handoff_secret_set ? "Secret set" : "HANDOFF_SECRET not set: hand-offs will fail")];
    if (s.handoff_failed) {
      kids.push(el("span", { class: "pill p-bad" }, `${s.handoff_failed} failed hand-off${s.handoff_failed > 1 ? "s" : ""}`),
        el("button", { type: "button", class: "act soft", onclick: async (e) => {
          e.target.disabled = true;
          try { const r = await api("/api/survey/admin/handoff-retry", { method: "POST", body: "{}" }); toast(`Retried ${r.tried}, sent ${r.sent}.`); status(); }
          catch (err) { toast(err.message); e.target.disabled = false; }
        } }, "Retry now"));
    } else kids.push(el("span", { class: "pill p-mute" }, "No failed hand-offs"));
    $("#status").replaceChildren(...kids);
  }

  async function load() {
    const r = await api("/api/collections/settings/records?perPage=1");
    const s = r.items[0];
    id = s.id;
    for (const f of TXT) form[f].value = s[f] || "";
    form.handoff_enabled.checked = !!s.handoff_enabled;
    status().catch(() => {});
  }

  function validate(d) {
    if (!d.business_name) return "Business name is required.";
    if (!d.booking_url) return "Add a booking page (it can be /book.html).";
    if (d.booking_url && !/^(\/|https?:\/\/)/.test(d.booking_url)) return "The booking page should start with / or https://.";
    if (d.handoff_enabled && !/^https?:\/\//.test(d.handoff_url)) return "The project 01 webhook should start with http:// or https://.";
    return "";
  }

  form.addEventListener("input", () => ($("#err").textContent = ""));
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const d = {};
    for (const f of TXT) d[f] = form[f].value.trim();
    d.handoff_enabled = form.handoff_enabled.checked;
    const problem = validate(d);
    if (problem) { $("#err").textContent = problem; return; }
    const btn = $("#save"); btn.disabled = true; btn.textContent = "Saving…";
    try { await api(`/api/collections/settings/records/${id}`, { method: "PATCH", body: JSON.stringify(d) }); toast("Settings saved."); }
    catch (err) { const k = Object.keys(err.data || {})[0]; $("#err").textContent = k ? `${k.replace(/_/g, " ")}: ${err.data[k].message}` : err.message; }
    finally { btn.disabled = false; btn.textContent = "Save settings"; }
  });
  PC.boot("settings", load);
})();
