// The slow motion of the two scenes.
//
// Dark mode: the star sky turns once every 20 minutes (CSS). Light mode: the sun travels a full
// ellipse once every 10 minutes, the sky lightens as it climbs, and the clouds drift (this file).
//
// Each theme keeps its own clock, and a clock only runs while its theme is on screen. Switching theme
// therefore never restarts anything: the other scene is paused exactly where you left it and carries on
// from there when you switch back. A full page reload starts both scenes from the beginning.
//
// The CSS reads these custom properties on <html>:
//   --dark-t   seconds the night sky has been showing (the stars and meteors start that far into their loops)
//   --sky-k    0 = warm dawn, 1 = pale midday (the light sky colours are mixed with it)
//   --sun-x, --sun-y   where the sun is, in pixels from the top left of the window
//   --sun-k    0 = low and red, 1 = high and cream (the colour of the sun itself)
//   --cloud-a, --cloud-b   how far the two cloud layers have drifted, in pixels

const LAP = 600 // seconds for one trip of the sun round its ellipse
const START = 0.043 // where on the lap the page starts: the sun has just come up over the ridges
const VISIBLE = 0.8 // the part of the lap above the horizon; the hidden part is crossed more quickly
const CLOUDS = [260, 400] // seconds for a cloud layer to drift one window width

const root = document.documentElement
const w = window as unknown as Record<string, unknown>

if (!w.__quartzSkyStarted) {
  w.__quartzSkyStarted = true

  const theme = () => root.getAttribute("saved-theme")
  const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches
  const now = () => performance.now() / 1000

  // seconds each theme has been on screen so far, and when its current spell began
  const shown = { dark: 0, light: 0 }
  let since = now()
  let current = theme() === "light" ? "light" : "dark"
  let timer = 0

  const smooth = (x: number) => x * x * (3 - 2 * x)

  // Places the sun and sets the sky for t seconds of light-mode time
  const apply = (t: number) => {
    const W = window.innerWidth
    const H = window.innerHeight
    const u = reduced() ? 0.3 : (START + t / LAP) % 1
    // the part below the horizon is crossed in the last fifth of the lap, out of sight behind the ridges
    const angle = u < VISIBLE ? (Math.PI * u) / VISIBLE : Math.PI + (Math.PI * (u - VISIBLE)) / (1 - VISIBLE)
    const x = W / 2 - 0.46 * W * Math.cos(angle)
    const y = 0.94 * H - 0.82 * H * Math.sin(angle)
    const height = Math.max(0, Math.sin(angle))
    root.style.setProperty("--sun-x", `${x.toFixed(1)}px`)
    root.style.setProperty("--sun-y", `${y.toFixed(1)}px`)
    root.style.setProperty("--sun-k", smooth(Math.min(1, height / 0.5)).toFixed(3))
    root.style.setProperty("--sky-k", smooth(Math.min(1, Math.max(0, (height - 0.2) / 0.7))).toFixed(3))
    if (!reduced()) {
      CLOUDS.forEach((seconds, i) => {
        const drift = -((t / seconds) % 1) * W
        root.style.setProperty(i === 0 ? "--cloud-a" : "--cloud-b", `${drift.toFixed(1)}px`)
      })
    }
  }

  const loop = () => {
    window.clearTimeout(timer)
    if (current !== "light") return
    apply(shown.light + (now() - since))
    if (!reduced()) timer = window.setTimeout(loop, 70)
  }

  const onTheme = () => {
    const next = theme() === "light" ? "light" : "dark"
    if (next === current) return
    shown[current as "dark" | "light"] += now() - since // park the scene we are leaving
    current = next
    since = now()
    if (next === "dark") root.style.setProperty("--dark-t", shown.dark.toFixed(2)) // stars carry on from here
    loop()
  }

  new MutationObserver(onTheme).observe(root, { attributes: true, attributeFilter: ["saved-theme"] })
  window.addEventListener("resize", () => current === "light" && apply(shown.light + (now() - since)))
  loop()
}
