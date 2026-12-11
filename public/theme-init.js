// Applies a kept light/dark choice before the first paint, so the page never flashes the other
// theme. No choice kept: the page follows the computer (prefers-color-scheme). The key is the kit
// ThemeToggle's ("kit-theme"). A file, not inline: the server's CSP allows only scripts from itself.
try {
  var t = localStorage.getItem("kit-theme");
  if (t === "light" || t === "dark") document.documentElement.setAttribute("data-theme", t);
} catch (e) {
  // blocked storage: follow the computer
}
