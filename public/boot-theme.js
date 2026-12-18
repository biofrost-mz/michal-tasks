// Startovací obrazovka (etapa 7): motiv podle uloženého nastavení ještě před
// načtením aplikace, aby start nebliknul jinou barvou. Samostatný soubor kvůli CSP.
(function () {
  var mode = "dark";
  try {
    var s = JSON.parse(localStorage.getItem("mt3:settings") || "{}");
    mode = s.themeMode || (s.dk === false ? "light" : "dark");
  } catch (e) { /* výchozí tmavý */ }
  if (mode === "system") mode = window.matchMedia && matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  var root = document.documentElement;
  root.classList.add(mode === "light" ? "light" : "dark");
  if (navigator.standalone || (window.matchMedia && matchMedia("(display-mode: standalone)").matches)) root.classList.add("pwa-standalone");
})();
