// Satoshi jako jediné písmo není v aplikaci. Stáhne se, jen když si ho někdo zvolil nebo si ho prohlíží.
const HREF = "https://api.fontshare.com/v2/css?f[]=satoshi@300,400,500,600,700,900&display=swap";

export function loadSatoshi() {
  if (document.querySelector("link[data-satoshi]")) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = HREF;
  link.dataset.satoshi = "";
  document.head.append(link);
}
