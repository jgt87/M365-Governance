// Applies the kept appearance before the first paint, so the page never flashes another theme:
// the colour mode ("kit-theme": light or dark; none follows the computer) and the palette
// ("m365gov-palette": grey; none is the default blue). The keys are src/lib/appearance.ts's.
// A file, not inline: the server's CSP allows only scripts from itself.
try {
  var t = localStorage.getItem("kit-theme");
  if (t === "light" || t === "dark") document.documentElement.setAttribute("data-theme", t);
  if (localStorage.getItem("m365gov-palette") === "grey") document.documentElement.setAttribute("data-palette", "grey");
} catch (e) {
  // blocked storage: follow the computer, blue palette
}
