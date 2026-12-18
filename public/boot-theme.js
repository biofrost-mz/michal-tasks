// Startovací obrazovka (etapa 7): motiv podle uloženého nastavení ještě před
// načtením aplikace, aby start nebliknul jinou barvou. Barva akcentu odpovídá
// tokenům --zt-action v src/design/tokens.css (kontroluje test:boot). Samostatný soubor kvůli CSP.
(function () {
  var mode = "dark";
  var accent = "amber"; // výchozí akcent aplikace (DEFAULT_UI_SETTINGS)
  try {
    var s = JSON.parse(localStorage.getItem("mt3:settings") || "{}");
    mode = s.themeMode || (s.dk === false ? "light" : "dark");
    if (typeof s.accent === "string") accent = s.accent;
    // Akcent nového stylu (zelená, žlutá…) je u účtu v rozšíření; starý klíč drží
    // jeho náhradu. Bez znalosti účtu ho použijeme, jen když je jednoznačný.
    var fallback = { green: "emerald", yellow: "amber", peach: "rose", mono: "slate" };
    var ext = s["zentero.ui.v1"];
    var ids = ext && typeof ext === "object" ? Object.keys(ext) : [];
    var own = ids.length === 1 && ext[ids[0]] && ext[ids[0]].accent;
    if (own && fallback[own] === accent) accent = own;
  } catch (e) { /* výchozí tmavý a jantarový */ }
  if (accent === "sky") accent = "blue";
  if (mode === "system") mode = window.matchMedia && matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  var root = document.documentElement;
  root.classList.add(mode === "light" ? "light" : "dark");
  if (/^[a-z]{3,10}$/.test(accent)) root.setAttribute("data-boot-accent", accent);
  if (navigator.standalone || (window.matchMedia && matchMedia("(display-mode: standalone)").matches)) root.classList.add("pwa-standalone");
})();
