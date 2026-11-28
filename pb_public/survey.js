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
  function save(data) {
    queue = queue.then(() => api("POST", "/api/survey/answer", { token: state.token, data }))
      .then((r) => {
        if (r.status === 200 && r.body.stop && !state.stopped) { state.stopped = true; showResult(r.body.stop); }
      })
      .catch(() => {}); // a lost save shows up as drop-off; the homeowner isn't blocked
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
      email: f.elements.email.value, sms_consent: f.elements.sms_consent.checked,
    })).then((r) => {
      $("cgo").disabled = false;
      if (r.status === 200) { state.stopped = true; showResult(r.body.result, f.elements.sms_consent.checked); return; }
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
  function showResult(r, texted) {
    $("survey").hidden = true; $("contact").hidden = true; $("result").hidden = false;
    state.current = "result"; state.outcome = r.outcome;
    const phone = r.business_phone || "";
    const tel = "tel:" + phone.replace(/[^\d+]/g, "");
    const badge = $("rbadge"), cta = $("rcta"), list = $("rlist");
    list.hidden = true; list.innerHTML = "";
    $("rtext").textContent = r.text || "";
    if (r.outcome === "qualified") {
      setStep(9, "done");
      badge.className = "badge good"; badge.textContent = "✓";
      $("rhead").textContent = "Good news, " + r.first_name + ". We can help.";
      cta.className = "cta"; cta.textContent = "Pick a time";
      cta.href = (r.booking_url || "/book.html") + "?r=" + encodeURIComponent(state.token);
      $("rfine").textContent = texted ? "We'll also text you to confirm." : "Or call us: " + phone;
    } else if (r.outcome === "cold") {
      setStep(9, "done");
      badge.className = "badge good"; badge.textContent = "✓";
      $("rhead").textContent = "Thanks, " + r.first_name + ".";
      cta.className = "cta soft"; cta.textContent = "Need us sooner? Call " + phone; cta.href = tel;
      $("rfine").textContent = "";
    } else {
      setStep(9, "grey");
      $("step").textContent = "Done";
      badge.className = "badge info"; badge.textContent = "i";
      $("rhead").textContent = r.outcome === "not_fit_renter" ? "Thanks. We're not the right fit for this one." : "Sorry, we don't cover that area yet.";
      if (r.outcome === "not_fit_renter") {
        list.hidden = false;
        for (const t of ["Share our number with your landlord", "Need a repair instead? Call us, we can still help"]) {
          const li = document.createElement("li"); li.textContent = t; list.appendChild(li);
        }
      }
      cta.className = "cta soft"; cta.textContent = "Call " + phone; cta.href = tel;
      $("rfine").textContent = "We won't text you about this request.";
    }
    $("rhead").focus && $("rhead").setAttribute("tabindex", "-1");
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
