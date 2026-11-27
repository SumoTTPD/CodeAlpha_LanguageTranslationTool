(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const input = $("input"), output = $("output"), meta = $("meta"), alertBox = $("alert");
  const goBtn = $("go"), speakBtn = $("speak"), copyBtn = $("copy");
  let AUTO = "Auto-detect", langs = [], speechMap = {};
  const DEFAULT = {src: ["Auto-detect", "English", "Bengali"], tgt: ["Bengali", "English", "Hindi", "Arabic"], s: "Auto-detect", t: "Bengali"};
  let state = load("translator-state", DEFAULT);
  let history = load("translator-history", []);
  let lastTranslation = "", lastTarget = "", audio = null, lastIcon = null;

  function load(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v || d; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function icon(btn, id) { btn.querySelector("use").setAttribute("href", "#" + id); }

  function showAlert(kind, msg, details) {
    alertBox.textContent = "";
    if (!msg) return;
    const a = el("div", "alert " + kind, msg);
    if (details && details.length) {
      const d = el("details"); d.appendChild(el("summary", null, "Technical details"));
      d.appendChild(el("pre", null, details.join("\n"))); a.appendChild(d);
    }
    alertBox.appendChild(a);
  }

  // ----- language chips and menus
  function renderChips(side) {
    const box = $(side + "-chips"), list = state[side], cur = side === "src" ? state.s : state.t;
    box.textContent = "";
    list.forEach((n) => {
      const c = el("button", "chip" + (n === cur ? " on" : ""), n);
      c.onclick = () => { side === "src" ? (state.s = n) : (state.t = n); save("translator-state", state); renderChips(side); };
      box.appendChild(c);
    });
  }
  function pick(side, name) {
    const list = state[side];
    if (!list.includes(name)) { list.splice(side === "src" ? 1 : 0, 0, name); if (list.length > 4) list.pop(); }
    side === "src" ? (state.s = name) : (state.t = name);
    state[side] = list.filter((n, i) => list.indexOf(n) === i);
    save("translator-state", state); renderChips(side);
  }
  function setupMenu(side) {
    const btn = $(side + "-more"), menu = $(side + "-menu"), search = menu.querySelector("input"), ul = menu.querySelector("ul");
    function fill() {
      const q = search.value.toLowerCase(); ul.textContent = "";
      const names = (side === "src" ? [AUTO] : []).concat(langs.map((l) => l.name));
      names.filter((n) => n.toLowerCase().includes(q)).forEach((n) => {
        const li = el("li", (side === "src" ? state.s : state.t) === n ? "on" : "", n);
        li.onclick = () => { pick(side, n); menu.hidden = true; };
        ul.appendChild(li);
      });
    }
    btn.onclick = (e) => { e.stopPropagation(); const open = menu.hidden; closeMenus(); if (open) { menu.hidden = false; search.value = ""; fill(); search.focus(); } };
    search.oninput = fill; menu.onclick = (e) => e.stopPropagation();
  }
  function closeMenus() { document.querySelectorAll(".menu").forEach((m) => (m.hidden = true)); }
  document.addEventListener("click", closeMenus);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMenus(); });

  function swap() {
    if (state.s === AUTO) return showAlert("info", "Pick a specific source language to swap.");
    const s = state.s, t = state.t;
    pick("src", t); pick("tgt", s);
    if (lastTranslation) { input.value = lastTranslation; output.textContent = ""; setOutput(""); count(); }
    showAlert("", "");
  }

  // ----- translate
  function setOutput(text) {
    output.textContent = text || "Translation";
    output.classList.toggle("muted", !text);
    speakBtn.disabled = copyBtn.disabled = !text;
  }
  function count() { $("count").textContent = input.value.length; }

  async function translate() {
    const text = input.value.trim();
    showAlert("", ""); stopAudio();
    if (!text) { showAlert("warning", "Please type some text to translate."); return; }
    goBtn.disabled = true; meta.textContent = "";
    output.className = "output"; output.textContent = "";
    const sk = el("div", "skeleton"); sk.append(el("i"), el("i"), el("i")); output.appendChild(sk);
    try {
      const r = await fetch("/api/translate", {method: "POST", headers: {"Content-Type": "application/json"},
        body: JSON.stringify({text, source: state.s, target: state.t})});
      const d = await r.json();
      if (!r.ok) { setOutput(""); showAlert(d.kind === "input" ? "warning" : "error", d.error, d.details); return; }
      lastTranslation = d.translation; lastTarget = state.t;
      setOutput(d.translation);
      meta.textContent = d.service + " · " + d.seconds + "s";
      if (!d.google) showAlert("info", "Google Translate was busy, so MyMemory translated this instead. Quality may differ slightly.");
      addHistory({s: state.s, t: state.t, in: text, out: d.translation});
    } catch (e) {
      setOutput(""); showAlert("error", "Could not reach the app. Make sure it is still running in the terminal.");
    } finally { goBtn.disabled = false; }
  }

  // ----- copy / speak
  async function copyResult() {
    if (!lastTranslation) return;
    try { await navigator.clipboard.writeText(lastTranslation); }
    catch (e) { const ta = el("textarea"); ta.value = lastTranslation; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); }
    icon(copyBtn, "i-check"); setTimeout(() => icon(copyBtn, "i-copy"), 1500);
  }
  function stopAudio() { if (audio) { audio.pause(); audio = null; } icon(speakBtn, "i-play"); }
  async function speak() {
    if (audio) return stopAudio();
    if (!lastTranslation) return;
    icon(speakBtn, "i-stop");
    try {
      const r = await fetch("/api/speak", {method: "POST", headers: {"Content-Type": "application/json"},
        body: JSON.stringify({text: lastTranslation, language: lastTarget})});
      if (!r.ok) { const d = await r.json(); stopAudio(); showAlert("warning", d.error); return; }
      const url = URL.createObjectURL(await r.blob());
      audio = new Audio(url); audio.onended = () => { URL.revokeObjectURL(url); stopAudio(); };
      audio.play();
    } catch (e) { stopAudio(); showAlert("error", "Could not play audio."); }
  }

  // ----- history
  function addHistory(item) {
    history = [item].concat(history.filter((h) => !(h.in === item.in && h.t === item.t))).slice(0, 8);
    save("translator-history", history); renderHistory();
  }
  function renderHistory() {
    const box = $("history"); box.textContent = ""; $("history-card").hidden = !history.length;
    history.forEach((h) => {
      const b = el("button", "h-item"); b.append(el("small", null, h.s + " → " + h.t), el("span", null, h.in), el("span", "muted", h.out));
      b.onclick = () => { input.value = h.in; count(); state.s = h.s; state.t = h.t; pick("src", h.s); pick("tgt", h.t); lastTranslation = h.out; lastTarget = h.t; setOutput(h.out); meta.textContent = ""; };
      box.appendChild(b);
    });
  }

  // ----- wiring
  input.addEventListener("input", count);
  input.addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") translate(); });
  goBtn.onclick = translate; copyBtn.onclick = copyResult; speakBtn.onclick = speak; $("swap").onclick = swap;
  $("clear").onclick = () => { input.value = ""; count(); setOutput(""); lastTranslation = ""; showAlert("", ""); stopAudio(); input.focus(); };
  $("clear-history").onclick = () => { history = []; save("translator-history", history); renderHistory(); };
  document.querySelectorAll("[data-text]").forEach((b) => (b.onclick = () => { input.value = b.dataset.text; count(); pick("src", "English"); translate(); }));

  fetch("/api/languages").then((r) => r.json()).then((d) => {
    AUTO = d.auto; langs = d.languages; langs.forEach((l) => (speechMap[l.name] = l.speech));
    renderChips("src"); renderChips("tgt"); setupMenu("src"); setupMenu("tgt"); renderHistory(); setOutput("");
  }).catch(() => showAlert("error", "Could not load the language list. Restart the app and refresh."));
})();
