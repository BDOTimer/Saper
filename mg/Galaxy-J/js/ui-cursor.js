/* Универсальный hand-курсор для динамически созданных кликабельных элементов.
   CSS (css/ui-cursor.css) покрывает стандартные теги, этот скрипт — всё
   остальное, у чего в стилях уже стоит cursor:pointer. */
(() => {
  const src = document.currentScript && document.currentScript.src;
  const base = new URL("../res/cursor/", src || location.href).href;
  const HAND = 'url("' + base + 'hand-64.png") 22 0, pointer';

  const SEL = [
    "a[href]", "button", "input", "label", "select", "summary",
    '[role="button"]', '[role="checkbox"]', '[role="radio"]',
    '[role="slider"]', '[role="tab"]', '[role="switch"]',
    "[onclick]", '[tabindex]:not([tabindex="-1"])',
    '[contenteditable="true"]', ".clickable", ".trade-row",
  ].join(",");

  document.addEventListener(
    "pointerover",
    (e) => {
      const t = e.target;
      if (!(t instanceof Element)) return;

      const hit = t.closest(SEL);
      const el = hit || (getComputedStyle(t).cursor === "pointer" ? t : null);
      if (!el) return;
      if (el.closest("[disabled],[aria-disabled='true']")) return;

      el.style.setProperty("cursor", HAND);
    },
    true
  );
})();
