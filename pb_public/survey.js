// Survey page: questions 1-8 rendered by the Formbricks survey engine (MIT), question 9 and the endings
// are ours. Every answer is saved as it's given; the server decides stops, score and outcome.
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const api = (method, path, body) =>
    fetch(path, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) })
      .then((r) => r.json().catch(() => ({})).then((j) => ({ status: r.status, body: j })));

  const STEP_OF = { q1_need: 1, q2_urgency: 2, q3_ownership: 3, q4_zip: 4, q5_home: 5, q6_age: 6, q7_system: 7, q8_symptom: 8, q8_budget: 8 };
  const state = { token: null, def: null, cfg: null, newSystem: false, current: "q1_need", stopped: false, n: 0 };
  window.__survey = state; // read by the browser tests

  function setStep(n, mode) {
    $("step").textContent = mode === "done" ? "Done" : n + " of 9";
    const bar = $("prog");
    bar.classList.toggle("done", mode === "done");
    bar.classList.toggle("grey", mode === "grey");
    bar.firstElementChild.style.width = (mode ? 100 : Math.round(((n - 1) / 9) * 100)) + "%";
  }

  // ---- saving: one request at a time, in order ----
  let queue = Promise.resolve();
  const post = (data) => api("POST", "/api/survey/answer", { token: state.token, data });
  function save(data) {
    // One retry on a dropped connection. If it still fails, the contact step notices the gap and sends the
    // homeowner back to that question (see "missing" below), so nobody is stuck.
    queue = queue.then(() => post(data).catch(() => new Promise((ok) => setTimeout(ok, 800)).then(() => post(data))))
      .then((r) => {
        if (r.status === 200 && r.body.stop && !state.stopped) { state.stopped = true; showResult(r.body.stop); }
      })
      .catch(() => {});
    return queue;
  }

  // ---- the engine ----
  // Question 8 depends on question 1. The engine's logic only sees the current answer, so the page puts the
  // matching question-8 variant straight after question 7; both variants end the engine part of the survey.
  function buildSurvey() {
    const s = JSON.parse(JSON.stringify(state.def.survey));
    s.styling = { hideProgressBar: true };
    const qs = s.questions;
    const i = qs.findIndex((q) => q.id === "q8_symptom"), j = qs.findIndex((q) => q.id === "q8_budget");
    const symptom = qs[i], budget = qs[j];
    qs.splice(Math.min(i, j), 2, ...(state.newSystem ? [budget, symptom] : [symptom, budget]));
    return s;
  }

  // Each render gets a fresh container: the engine resets to question 1 when its questions change unless it's
  // told where it is, and a fresh mount makes "where it is" exact (used for Back from question 9).
  function render(activeQuestionId) {
    const host = $("survey");
    host.innerHTML = "";
    const div = document.createElement("div");
    div.id = "fb-" + ++state.n;
    host.appendChild(div);
    window.formbricksSurveys.renderSurveyInline({
      survey: buildSurvey(), containerId: div.id, brandColor: "#121826", isBrandingEnabled: false,
      activeQuestionId,
      onActiveQuestionChange: onQuestion,
      onResponse: (resp) => {
        const data = {};
        for (const k of Object.keys(resp.data)) if (STEP_OF[k]) data[k] = resp.data[k];
        if (!Object.keys(data).length) return;
        save(data);
        if (data.q1_need !== undefined) {
          const ns = data.q1_need === "New system";
          if (ns !== state.newSystem) { state.newSystem = ns; setTimeout(() => render("q2_urgency"), 0); }
        }
      },
      onFinished: () => { queue.then(() => { if (!state.stopped) showContact(); }); },
    });
    if (activeQuestionId) onQuestion(activeQuestionId);
  }

  function onQuestion(qid) {
    if (!STEP_OF[qid]) return;
    state.current = qid;
    setStep(STEP_OF[qid]);
    if (qid === "q4_zip") setTimeout(zipSetup, 50);
  }

  // Tap to continue: picking an answer moves on, like the mockup. "Next" stays for keyboard users.
  $("survey").addEventListener("change", (e) => {
    if (e.target && e.target.type === "radio") {
      const form = e.target.closest("form");
      setTimeout(() => { const b = form && form.querySelector("button[type=submit]"); if (b) b.click(); }, 220);
    }
  });

  // ---- question 4: live service-area check (FR-05) ----
  let zipTimer = null;
  function zipNote() {
    let n = document.querySelector("#survey .zipnote");
    const input = document.querySelector("#survey input[type=text]");
    if (!n && input) {
      n = document.createElement("div");
      n.className = "zipnote hint";
      n.setAttribute("role", "status");
      (input.parentElement || input).insertAdjacentElement("afterend", n);
    }
    return n;
  }
  function zipSetup() {
    const input = document.querySelector("#survey input[type=text]");
    if (!input) return;
    input.setAttribute("inputmode", "numeric");
    input.setAttribute("maxlength", "5");
    input.setAttribute("autocomplete", "postal-code");
    zipShow(input.value);
  }
  function zipShow(v) {
    const n = zipNote();
    if (!n) return;
    v = String(v || "").trim();
    clearTimeout(zipTimer);
    if (!/^\d{5}$/.test(v)) { n.className = "zipnote hint"; n.textContent = "Enter the 5-digit ZIP code."; return; }
    zipTimer = setTimeout(() => api("GET", "/api/survey/zip/" + v).then((r) => {
      if (r.status !== 200) return;
      if (r.body.in_area) { n.className = "zipnote ok"; n.textContent = "✓ Great, we serve " + r.body.area + " " + v; }
      else { n.className = "zipnote no"; n.textContent = "We don't cover " + v + " yet."; }
    }), 200);
  }
  $("survey").addEventListener("input", (e) => {
    if (state.current === "q4_zip" && e.target && e.target.type === "text") {
      const clean = e.target.value.replace(/\D/g, "").slice(0, 5);
      if (clean !== e.target.value) e.target.value = clean;
      zipShow(clean);
    }
  });
  // Block a ZIP that isn't 5 digits before the engine sees it (capture runs before the engine's handler).
  $("survey").addEventListener("submit", (e) => {
    if (state.current !== "q4_zip") return;
    const input = e.target.querySelector("input[type=text]");
    if (input && !/^\d{5}$/.test(input.value.trim())) {
      e.preventDefault(); e.stopPropagation();
      const n = zipNote(); if (n) { n.className = "zipnote no"; n.textContent = "Enter the 5-digit ZIP code."; }
    }
  }, true);

  // ---- question 9 ----
  function showContact() {
    $("survey").hidden = true;
    $("contact").hidden = false;
    state.current = "q9_contact";
    setStep(9);
    $("cform").elements.name.focus();
  }
  $("cback").addEventListener("click", () => {
    $("contact").hidden = true;
    $("survey").hidden = false;
    render(state.newSystem ? "q8_budget" : "q8_symptom");
  });
  $("cform").addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target;
    for (const m of f.querySelectorAll(".msg")) m.textContent = "";
    for (const i of f.querySelectorAll("input")) i.removeAttribute("aria-invalid");
    $("cerr").textContent = "";
    // Quick check before sending (the server checks again).
    const local = {};
    if (f.elements.name.value.trim().length < 2) local.name = "Please enter your name.";
    if (f.elements.phone.value.replace(/\D/g, "").length < 10) local.phone = "Please enter a mobile number we can text.";
    if (Object.keys(local).length) { showErrors(f, local); return; }
    $("cgo").disabled = true;
    queue.then(() => api("POST", "/api/survey/contact", {
      token: state.token, name: f.elements.name.value, phone: f.elements.phone.value,
      email: f.elements.email.value, sms_consent: f.elements.sms_consent.checked, company: f.elements.company.value,
    })).then((r) => {
      $("cgo").disabled = false;
      if (r.status === 200) { state.stopped = true; showResult(r.body.result, f.elements.sms_consent.checked); return; }
      if (r.body && Array.isArray(r.body.missing) && r.body.missing.length) {
        // An earlier answer never reached the server: go back to it, then the survey comes back here.
        const first = r.body.missing[0];
        const qid = first === "q8" ? (state.newSystem ? "q8_budget" : "q8_symptom") : first;
        $("contact").hidden = true; $("survey").hidden = false;
        render(qid);
        const note = document.createElement("p"); note.className = "zipnote hint"; note.textContent = "One answer didn't save. Please answer this one again.";
        $("survey").prepend(note);
        return;
      }
      const errs = (r.body && r.body.errors) || {};
      showErrors(f, errs);
      if (!Object.keys(errs).length) $("cerr").textContent = (r.body && r.body.message) || "Something went wrong. Please try again.";
    }).catch(() => { $("cgo").disabled = false; $("cerr").textContent = "No connection. Please try again."; });
  });

  function showErrors(f, errs) {
    for (const k of Object.keys(errs)) {
      const m = f.querySelector('.msg[data-for="' + k + '"]'); if (m) m.textContent = errs[k];
      if (f.elements[k]) f.elements[k].setAttribute("aria-invalid", "true");
    }
    const first = Object.keys(errs)[0]; if (first && f.elements[first]) f.elements[first].focus();
  }
  // A field's message clears as soon as it's edited.
  $("cform").addEventListener("input", (e) => {
    const n = e.target && e.target.name;
    const m = n && $("cform").querySelector('.msg[data-for="' + n + '"]');
    if (m) { m.textContent = ""; e.target.removeAttribute("aria-invalid"); }
  });

  // ---- endings (FR-07): never the score or tier (BR-07) ----
  // One entry per outcome. Text under the heading comes from the owner's settings (r.text).
  const ENDINGS = {
    qualified: { bar: "done", badge: ["good", "✓"], head: (r) => `Good news, ${r.first_name}. We can help.`, cta: "primary",
      ctaText: () => "Pick a time", href: (r) => (r.booking_url || "/book.html") + "?r=" + encodeURIComponent(state.token),
      fine: (r, texted) => (texted ? "We'll also text you to confirm." : "Or call us: " + r.business_phone) },
    cold: { bar: "done", badge: ["good", "✓"], head: (r) => `Thanks, ${r.first_name}.`, cta: "soft",
      ctaText: (r) => "Need us sooner? Call " + r.business_phone, fine: () => "" },
    not_fit_renter: { bar: "grey", badge: ["info", "i"], head: () => "Thanks. We're not the right fit for this one.", cta: "soft",
      list: ["Share our number with your landlord", "Need a repair instead? Call us, we can still help"],
      ctaText: (r) => "Call " + r.business_phone, fine: () => "We won't text you about this request." },
    not_fit_area: { bar: "grey", badge: ["info", "i"], head: () => "Sorry, we don't cover that area yet.", cta: "soft",
      ctaText: (r) => "Call " + r.business_phone, fine: () => "We won't text you about this request." },
  };

  function showResult(r, texted) {
    const end = ENDINGS[r.outcome] || ENDINGS.not_fit_area;
    $("survey").hidden = true; $("contact").hidden = true; $("result").hidden = false;
    state.current = "result"; state.outcome = r.outcome;
    setStep(9, end.bar);
    $("step").textContent = "Done";
    $("rbadge").className = "badge " + end.badge[0]; $("rbadge").textContent = end.badge[1];
    $("rhead").textContent = end.head(r);
    $("rtext").textContent = r.text || "";
    const list = $("rlist");
    list.replaceChildren(...(end.list || []).map((t) => { const li = document.createElement("li"); li.textContent = t; return li; }));
    list.hidden = !end.list;
    const cta = $("rcta");
    cta.className = end.cta === "primary" ? "cta" : "cta soft";
    cta.textContent = end.ctaText(r);
    cta.href = end.href ? end.href(r) : "tel:" + String(r.business_phone || "").replace(/[^\d+]/g, "");
    $("rfine").textContent = end.fine(r, texted);
    $("rhead").setAttribute("tabindex", "-1");
    window.scrollTo(0, 0);
  }

  // ---- start ----
  const src = new URLSearchParams(location.search).get("src") || "website";
  Promise.all([api("GET", "/api/survey/config"), api("GET", "/api/survey/definition"), api("POST", "/api/survey/start", { source: src })])
    .then(([cfg, def, st]) => {
      if (cfg.status !== 200 || def.status !== 200 || st.status !== 200) throw new Error("setup");
      state.cfg = cfg.body; state.def = def.body; state.token = st.body.token;
      for (const el of document.querySelectorAll(".biz")) el.textContent = cfg.body.business_name;
      setStep(1);
      render();
      state.ready = true;
    })
    .catch(() => {
      $("survey").innerHTML = '<p class="lead" style="margin-top:24px">Sorry, the survey didn\'t load. Please call us instead.</p>';
    });
})();
