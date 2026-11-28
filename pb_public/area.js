// Service area (FR-12): add, switch off or remove ZIP codes.
(() => {
  const { $, el, api, toast } = PC;
  const form = $("#add");

  async function load() {
    const r = await api("/api/collections/service_area/records?perPage=500&sort=zip");
    $("#rows").replaceChildren(...r.items.map((z) => el("tr", {},
      el("td", { class: "nowrap" }, el("b", {}, z.zip)),
      el("td", {}, z.area),
      el("td", {}, el("label", { class: "switch" }, el("input", { type: "checkbox", checked: z.active, "aria-label": `Cover ${z.zip}`, onchange: async (e) => {
        try { await api(`/api/collections/service_area/records/${z.id}`, { method: "PATCH", body: JSON.stringify({ active: e.target.checked }) }); toast(`${z.zip} ${e.target.checked ? "covered" : "switched off"}.`); count(); }
        catch (err) { e.target.checked = !e.target.checked; toast(err.message); }
      } }), "covered")),
      el("td", {}, el("button", { class: "linkbtn", onclick: async () => {
        if (!confirm(`Remove ${z.zip} (${z.area}) from the service area?`)) return;
        try { await api(`/api/collections/service_area/records/${z.id}`, { method: "DELETE" }); toast(`${z.zip} removed.`); load(); } catch (err) { toast(err.message); }
      } }, "Remove")))));
    count();
  }
  function count() {
    const boxes = [...document.querySelectorAll("#rows input[type=checkbox]")];
    $("#count").textContent = `${boxes.filter((b) => b.checked).length} of ${boxes.length} ZIP codes covered.`;
  }

  form.addEventListener("input", () => ($("#err").textContent = ""));
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const zip = form.zip.value.trim(), area = form.area.value.trim();
    if (!/^\d{5}$/.test(zip)) { $("#err").textContent = "Enter a 5-digit ZIP code."; form.zip.focus(); return; }
    if (!area) { $("#err").textContent = "Give the area a name."; form.area.focus(); return; }
    if ([...document.querySelectorAll("#rows td:first-child")].some((td) => td.textContent.trim() === zip)) {
      $("#err").textContent = `${zip} is already on the list.`; form.zip.focus(); return;
    }
    try {
      await api("/api/collections/service_area/records", { method: "POST", body: JSON.stringify({ zip, area, active: true }) });
      form.reset(); toast(`${zip} added.`); load();
    } catch (err) { $("#err").textContent = err.data && err.data.zip ? `${zip} is already on the list.` : err.message; }
  });
  PC.boot("area", load);
})();
