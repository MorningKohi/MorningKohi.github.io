// A small radio mast with a blinking red beacon on a distant mountain (dark mode only).
// Its place and look are in quartz/styles/custom.scss (#radio-mast). It is added to <html>, not to
// <body>, so Quartz's page-to-page navigation leaves it alone.

if (!document.getElementById("radio-mast")) {
  const mast = document.createElement("div")
  mast.id = "radio-mast"
  mast.setAttribute("aria-hidden", "true")
  mast.innerHTML =
    '<svg viewBox="0 0 12 40" preserveAspectRatio="none" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round">' +
    '<path d="M2 40 L5.4 7 M10 40 L6.6 7 M6 7 L6 1.5"/>' +
    '<path d="M3.6 26 L8.4 26 M4.4 17 L7.6 17 M3 33 L9 33 M3.6 26 L8.4 33 M8.4 26 L3.6 33 M4.4 17 L7.6 26 M7.6 17 L4.4 26"/>' +
    "</svg><i></i>"
  document.documentElement.appendChild(mast)
}
