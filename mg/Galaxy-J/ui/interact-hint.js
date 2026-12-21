(function (root) {
  "use strict";

  const STYLE_ID = "interact-hud-style";
  const ROOT_ID = "interact-hud";
  const DEFAULT_KEY = "R";
  const DEFAULT_MS = 3200;

  const state = {
    root: null,
    promptEl: null,
    keyEl: null,
    textEl: null,
    hintEl: null,
    msgEl: null,
    visible: false,
    promptSig: "",
    msgTimer: 0,
  };

  function doc() {
    return typeof document !== "undefined" ? document : null;
  }

  function ensureStyle() {
    const d = doc();
    if (!d || d.getElementById(STYLE_ID)) return;
    const style = d.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
      "#interact-hud {",
      "  position: fixed;",
      "  left: 50%;",
      "  bottom: 64px;",
      "  z-index: 140;",
      "  transform: translateX(-50%);",
      "  pointer-events: none;",
      "  user-select: none;",
      "  font-family: \"Share Tech Mono\", \"Courier New\", monospace;",
      "  color: #ffe9c4;",
      "}",
      "#interact-hud .ih-prompt {",
      "  display: flex;",
      "  align-items: center;",
      "  gap: 10px;",
      "  padding: 7px 16px 7px 8px;",
      "  border: 1px solid rgba(255, 196, 96, 0.5);",
      "  border-radius: 4px;",
      "  background: linear-gradient(180deg, rgba(16, 18, 10, 0.84) 0%, rgba(4, 7, 4, 0.82) 100%);",
      "  box-shadow: 0 0 20px rgba(255, 170, 60, 0.16), 0 0 0 1px rgba(0, 0, 0, 0.4), inset 0 0 22px rgba(255, 190, 90, 0.06);",
      "  -webkit-backdrop-filter: blur(3px);",
      "  backdrop-filter: blur(3px);",
      "  font-size: 15px;",
      "  line-height: 1;",
      "  letter-spacing: 0.05em;",
      "  text-shadow: 0 0 8px rgba(255, 180, 80, 0.45);",
      "  white-space: nowrap;",
      "  opacity: 0;",
      "  transform: translateY(8px);",
      "  transition: opacity 0.16s ease-out, transform 0.16s ease-out;",
      "}",
      "#interact-hud.is-on .ih-prompt {",
      "  opacity: 1;",
      "  transform: translateY(0);",
      "}",
      "#interact-hud .ih-key {",
      "  display: inline-flex;",
      "  align-items: center;",
      "  justify-content: center;",
      "  min-width: 27px;",
      "  height: 27px;",
      "  padding: 0 7px;",
      "  box-sizing: border-box;",
      "  border: 1px solid #ffd58a;",
      "  border-radius: 4px;",
      "  background: linear-gradient(180deg, #ffc35e 0%, #e08424 100%);",
      "  box-shadow: 0 0 14px rgba(255, 170, 60, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.4);",
      "  color: #1c1004;",
      "  font-family: Orbitron, \"Share Tech Mono\", monospace;",
      "  font-weight: 700;",
      "  font-size: 14px;",
      "  letter-spacing: 0;",
      "  text-shadow: none;",
      "}",
      "#interact-hud .ih-text {",
      "  font-size: 15px;",
      "}",
      "#interact-hud .ih-hint {",
      "  padding-left: 10px;",
      "  border-left: 1px solid rgba(125, 255, 176, 0.3);",
      "  color: rgba(168, 255, 208, 0.72);",
      "  font-size: 12px;",
      "  letter-spacing: 0.08em;",
      "  text-transform: uppercase;",
      "  text-shadow: 0 0 6px rgba(0, 255, 136, 0.35);",
      "}",
      "#interact-hud .ih-msg {",
      "  position: absolute;",
      "  left: 50%;",
      "  bottom: calc(100% + 10px);",
      "  width: max-content;",
      "  max-width: min(72vw, 640px);",
      "  box-sizing: border-box;",
      "  padding: 7px 15px;",
      "  border: 1px solid rgba(51, 255, 136, 0.46);",
      "  border-radius: 4px;",
      "  background: linear-gradient(180deg, rgba(3, 20, 12, 0.86) 0%, rgba(1, 8, 5, 0.82) 100%);",
      "  box-shadow: 0 0 22px rgba(0, 255, 136, 0.14), inset 0 0 26px rgba(0, 255, 136, 0.05);",
      "  color: #a8ffd0;",
      "  font-size: 13px;",
      "  line-height: 1.3;",
      "  letter-spacing: 0.04em;",
      "  text-align: center;",
      "  text-shadow: 0 0 6px rgba(0, 255, 136, 0.55);",
      "  white-space: normal;",
      "  opacity: 0;",
      "  transform: translate(-50%, 6px);",
      "  transition: opacity 0.2s ease-out, transform 0.2s ease-out;",
      "}",
      "#interact-hud.is-msg .ih-msg {",
      "  opacity: 1;",
      "  transform: translate(-50%, 0);",
      "}",
    ].join("\n");
    (d.head || d.documentElement).appendChild(style);
  }

  function ensureRoot() {
    const d = doc();
    if (!d) return null;
    if (state.root && state.root.isConnected) return state.root;
    ensureStyle();
    let el = d.getElementById(ROOT_ID);
    if (!el) {
      el = d.createElement("div");
      el.id = ROOT_ID;
      el.setAttribute("aria-live", "polite");
      const msg = d.createElement("div");
      msg.className = "ih-msg";
      const prompt = d.createElement("div");
      prompt.className = "ih-prompt";
      const key = d.createElement("span");
      key.className = "ih-key";
      key.textContent = DEFAULT_KEY;
      const text = d.createElement("span");
      text.className = "ih-text";
      const hint = d.createElement("span");
      hint.className = "ih-hint";
      hint.style.display = "none";
      prompt.appendChild(key);
      prompt.appendChild(text);
      prompt.appendChild(hint);
      el.appendChild(msg);
      el.appendChild(prompt);
      (d.body || d.documentElement).appendChild(el);
    }
    state.root = el;
    state.promptEl = el.querySelector(".ih-prompt");
    state.keyEl = el.querySelector(".ih-key");
    state.textEl = el.querySelector(".ih-text");
    state.hintEl = el.querySelector(".ih-hint");
    state.msgEl = el.querySelector(".ih-msg");
    state.visible = false;
    state.promptSig = "";
    return el;
  }

  function show(prompt) {
    const el = ensureRoot();
    if (!el) return;
    const has = !!(prompt && prompt.text);
    if (has) {
      const key = prompt.key != null ? String(prompt.key) : DEFAULT_KEY;
      const text = String(prompt.text);
      const hint = prompt.hint != null ? String(prompt.hint) : "";
      const sig = key + "|" + text + "|" + hint;
      if (sig !== state.promptSig) {
        state.promptSig = sig;
        if (state.keyEl && state.keyEl.textContent !== key) state.keyEl.textContent = key;
        if (state.textEl) state.textEl.textContent = text;
        if (state.hintEl) {
          state.hintEl.textContent = hint;
          state.hintEl.style.display = hint ? "" : "none";
        }
      }
    } else if (state.promptSig !== "") {
      state.promptSig = "";
    }
    if (state.visible !== has) {
      state.visible = has;
      el.classList.toggle("is-on", has);
    }
  }

  function notify(text, msOrMeta) {
    const el = ensureRoot();
    if (!el || text == null || text === "") return;
    let ms = DEFAULT_MS;
    if (typeof msOrMeta === "number" && isFinite(msOrMeta)) ms = msOrMeta;
    else if (msOrMeta && typeof msOrMeta === "object" && typeof msOrMeta.ms === "number" && isFinite(msOrMeta.ms)) ms = msOrMeta.ms;
    if (state.msgTimer) {
      clearTimeout(state.msgTimer);
      state.msgTimer = 0;
    }
    const message = String(text);
    if (state.msgEl && state.msgEl.textContent !== message) state.msgEl.textContent = message;
    el.classList.remove("is-msg");
    void el.offsetWidth;
    el.classList.add("is-msg");
    state.msgTimer = setTimeout(function () {
      state.msgTimer = 0;
      if (state.root) state.root.classList.remove("is-msg");
    }, Math.max(600, ms));
  }

  function clear() {
    if (state.msgTimer) {
      clearTimeout(state.msgTimer);
      state.msgTimer = 0;
    }
    if (state.root) state.root.classList.remove("is-msg", "is-on");
    state.visible = false;
    state.promptSig = "";
  }

  function isVisible() {
    return state.visible;
  }

  const INTERACT_HUD = {
    show: show,
    notify: notify,
    clear: clear,
    isVisible: isVisible,
    ensure: ensureRoot,
  };

  if (root.GJ && typeof root.GJ.export === "function") {
    root.GJ.export("INTERACT_HUD", INTERACT_HUD);
  } else {
    root.INTERACT_HUD = INTERACT_HUD;
  }
})(typeof window !== "undefined" ? window : globalThis);
