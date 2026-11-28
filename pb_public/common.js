// Shared admin code for the owner pages (same shell as projects 09 and 01): sign-in, sidebar, API calls, small helpers.
// Each page calls PC.boot("<page>", start) and gets start() once signed in.
window.PC = (() => {
  const KEY = "pc_admin_token";
  let token = "";
  try { token = sessionStorage.getItem(KEY) || ""; } catch (_) {}
  let onReady = null;

  const $ = (s, root = document) => root.querySelector(s);

  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const k in attrs || {}) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === "class") e.className = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) e.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return e;
  }

  async function api(path, opts = {}) {
    const res = await fetch(path, {
      ...opts,
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: token } : {}), ...(opts.headers || {}) },
    });
    if (res.status === 401 || (res.status === 403 && token)) { signOut(); throw new Error("Please sign in again."); }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(body.message || "Request failed (" + res.status + ")");
      err.data = body.data || {};
      throw err;
    }
    return body;
  }

  function toast(msg) {
    let t = $("#toast");
    if (!t) { t = el("div", { id: "toast", class: "toast", role: "status" }); document.body.append(t); }
    t.textContent = msg; t.hidden = false;
    clearTimeout(toast.h); toast.h = setTimeout(() => (t.hidden = true), 3800);
  }

  // ----- dates and labels -----
  const parse = (s) => (s ? new Date(String(s).replace(" ", "T")) : null);
  function ago(d) {
    if (!d) return "";
    const m = Math.round((Date.now() - d) / 60000);
    if (m < 1) return "just now"; if (m < 60) return m + " min ago";
    const h = Math.round(m / 60); if (h < 24) return h + "h ago";
    const days = Math.round(h / 24); return days === 1 ? "yesterday" : days + "d ago";
  }
  const when = (d) => (d ? d.toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" }) : "");
  const initials = (n) => String(n || "?").split(" ").map((p) => p[0]).join("").slice(0, 2).toUpperCase();
  const COLORS = ["#3056d3", "#12855a", "#c2410c", "#7c3aed", "#0e7490", "#b45309"];
  const colorFor = (s) => COLORS[[...String(s)].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];
  const label = (s) => String(s || "").replace(/_/g, " ");
  const ISSUE_LABELS = {};

  function stars(n) {
    return el("span", { class: "stars", "aria-label": `${n} out of 5 stars` }, "★".repeat(n), el("s", {}, "★".repeat(5 - n)));
  }

  // ----- sign-in -----
  function loginView() {
    const err = el("div", { class: "err", role: "alert" });
    const form = el("form", { class: "login-card" },
      el("div", { class: "logo" }, el("i", {}, "P"), "Peak Comfort"),
      el("h1", {}, "Sign in"),
      el("p", {}, "Use your PocketBase admin account."),
      el("label", {}, "Email", el("input", { type: "email", name: "email", autocomplete: "username", required: true })),
      el("label", {}, "Password", el("input", { type: "password", name: "password", autocomplete: "current-password", required: true })),
      el("button", { type: "submit" }, "Sign in"), err);
    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      err.textContent = "";
      const f = new FormData(form);
      try {
        const r = await api("/api/collections/_superusers/auth-with-password", {
          method: "POST", body: JSON.stringify({ identity: f.get("email"), password: f.get("password") }),
        });
        token = r.token;
        try { sessionStorage.setItem(KEY, token); } catch (_) {}
        form.reset();
        show();
      } catch (_) { err.textContent = "Sign-in failed. Check the email and password."; }
    });
    return el("div", { id: "login", class: "login" }, form);
  }

  function signOut() {
    token = "";
    try { sessionStorage.removeItem(KEY); } catch (_) {}
    $("#app").hidden = true;
    ($("#login") || document.body.appendChild(loginView())).hidden = false;
  }

  // ----- sidebar -----
  const NAV = [
    ["insights", "Survey insights", "insights.html"],
    ["responses", "Responses", "responses.html"],
    ["scoring", "Questions & scoring", "scoring.html"],
    ["area", "Service area", "area.html"],
    ["settings", "Settings", "settings.html"],
    ["survey", "Open the survey", "index.html"],
  ];
  function sidebar(active) {
    const side = $("#side");
    const badge = el("span", { class: "mode" }, el("span"), "Demo data: Peak Comfort HVAC is fictional");
    side.replaceChildren(
      el("div", { class: "logo" }, el("i", {}, "P"), "Peak Comfort"),
      el("nav", { "aria-label": "Main" }, NAV.map(([id, text, href]) =>
        el("a", { class: "nav" + (id === active ? " on" : ""), href, "aria-current": id === active ? "page" : null },
          text, id === "responses" ? el("b", { id: "fb-count", hidden: true, title: "Hot leads in the last 24 hours" }) : null))),
      el("div", { class: "sp" }), badge,
      el("button", { class: "out", onclick: signOut }, "Sign out"));
    refreshFeedbackCount();
  }
  function refreshFeedbackCount() {
    const since = new Date(Date.now() - 86400000).toISOString().replace("T", " ");
    api("/api/collections/responses/records?perPage=1&fields=id&filter=" + encodeURIComponent(`tier = 'hot' && finished_at >= '${since}'`))
      .then((r) => { const b = $("#fb-count"); if (b) { b.textContent = r.totalItems; b.hidden = !r.totalItems; } })
      .catch(() => {});
  }

  let page = "";
  function show() {
    const l = $("#login"); if (l) l.hidden = true;
    $("#app").hidden = false;
    sidebar(page); // after sign-in, so its API calls are authorised
    onReady().catch((e) => toast(e.message));
  }

  function boot(name, start) {
    page = name;
    onReady = start;
    if (token) show(); else signOut();
  }

  // ----- survey labels -----
  const TIER = { hot: ["Hot", "t-hot"], warm: ["Warm", "t-warm"], cold: ["Cold", "t-cold"] };
  const OUTCOME = { qualified: "Qualified", cold: "Cold", not_fit_renter: "Not a fit · renter", not_fit_area: "Out of area", in_progress: "Stopped", abandoned: "Stopped" };
  const STEP_NAME = { q1_need: 1, q2_urgency: 2, q3_ownership: 3, q4_zip: 4, q5_home: 5, q6_age: 6, q7_system: 7, q8: 8, q9_contact: 9 };
  function resultPill(r) {
    if (r.outcome === "qualified" || r.outcome === "cold") { const [t, c] = TIER[r.tier] || TIER.cold; return el("span", { class: "pill " + c }, t); }
    if (r.outcome === "not_fit_renter" || r.outcome === "not_fit_area") return el("span", { class: "pill t-nf" }, OUTCOME[r.outcome]);
    return el("span", { class: "pill t-part" }, "Stopped at Q" + Math.min(9, (r.answered_count || 0) + 1));
  }
  function meter(score, tier) {
    if (!score && score !== 0) return el("span", { class: "none" }, "–");
    return el("span", { class: "score" }, el("span", { class: "meter" }, el("b", { class: "m-" + (tier || "cold"), style: `width:${Math.max(3, score)}%` })), el("b", {}, score));
  }
  const tel = (p) => String(p || "").replace(/^\+1(\d{3})(\d{3})(\d{4})$/, "($1) $2-$3");

  return { $, el, api, toast, parse, ago, when, initials, colorFor, label, stars, ISSUE_LABELS, boot, refreshFeedbackCount,
    TIER, OUTCOME, STEP_NAME, resultPill, meter, tel };
})();
