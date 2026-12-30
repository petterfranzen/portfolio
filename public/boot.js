// Before first paint: mark that JS is running, and whether the scene behind the
// page will move. Without JS, or with reduced motion, the pictures in the HTML
// are the scene.
//
// A plain, blocking script in <head> on both pages, served from this origin:
// the CSP's script-src 'self' covers it, so there is no inline hash to pin.
(function () {
  var root = document.documentElement;
  root.classList.add("js");
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) root.classList.add("still");
})();
