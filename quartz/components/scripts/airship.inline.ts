// A steampunk airship that drifts slowly across the far distance, in both themes.
// Its place in the layers and its colours are in quartz/styles/custom.scss (#kohi-airship). It is added
// to <html>, not to <body>, so Quartz's page-to-page navigation leaves it alone, and it keeps one clock,
// so switching theme never restarts its flight.
//
// Console helper on the page: quartzAirshipFly(from) starts a new crossing; from is 0 (at the edge) to 1.

const CROSSING = 180 // seconds for one crossing of the window
const REST = 90 // seconds out of sight before it comes back the other way
const HEAD_START = 0 // when the page loads it is just out of sight, and flies in from the left edge

const ART =
  '<svg viewBox="0 0 400 240" overflow="visible">' +
  '<g stroke="var(--line)" stroke-width="2" stroke-linejoin="round">' +
  // tail fins and gas bag
  '<path d="M95,60 L32,18 L60,18 L125,44 Z M95,100 L32,142 L60,142 L125,116 Z" fill="var(--env2)"/>' +
  '<path d="M38,22 L105,56 M38,138 L105,104" fill="none"/>' +
  '<path d="M55,80 C72,40 140,28 215,30 C292,32 345,55 364,80 C345,105 292,128 215,130 C140,132 72,120 55,80 Z" fill="var(--env)"/>' +
  '<path d="M58,80 Q210,88 362,80" fill="none" stroke-width="1.5"/>' +
  '<g fill="none" stroke="var(--brass)" stroke-width="4">' +
  '<path d="M110,44 Q96,80 110,116"/><path d="M165,33 Q152,80 165,127"/><path d="M285,37 Q300,80 285,123"/><path d="M326,49 Q340,80 326,111"/></g>' +
  '<path d="M350,66 Q368,80 350,94 L372,82 L394,80 L372,78 Z" fill="var(--brass)"/>' +
  '<path d="M55,80 L18,66 L18,94 Z" fill="var(--env2)"/>' +
  // coffee-cup roundel (turned back the right way when the ship flies left)
  '<circle cx="228" cy="80" r="25" fill="var(--env2)" stroke="var(--brass)" stroke-width="4"/>' +
  '<g class="cup">' +
  '<path d="M217,74 h19 v10 a8,8 0 0 1 -8,8 h-3 a8,8 0 0 1 -8,-8 Z" fill="var(--brass)" stroke="none"/>' +
  '<path d="M236,77 q9,0 7,7 q-2,5 -8,3" fill="none" stroke="var(--brass)" stroke-width="3"/>' +
  '<path d="M222,70 q-4,-5 0,-9 M230,70 q-4,-5 0,-9" fill="none" stroke="var(--brass)"/></g>' +
  // pennant
  '<path d="M215,30 L215,4" fill="none"/><path class="pennant" d="M215,5 Q195,2 172,12 Q195,13 215,19 Z" fill="var(--brass)"/>' +
  // rigging, deck house and hull
  '<path d="M118,117 L148,168 M160,127 L172,168 M200,130 L197,152 M250,128 L240,152 M296,120 L272,168 M160,127 L197,152 M250,128 L272,168" fill="none" stroke-width="1.2"/>' +
  '<rect x="186" y="152" width="62" height="17" fill="var(--wood)"/>' +
  '<path d="M130,168 L292,168 C290,190 266,203 240,205 L170,205 C150,203 134,188 130,168 Z" fill="var(--wood)"/>' +
  '<path d="M133,176 L289,176" fill="none" stroke="var(--brass)" stroke-width="3"/>' +
  '<rect x="147" y="145" width="11" height="23" fill="var(--brass)"/><rect x="144" y="140" width="17" height="6" fill="var(--brass)"/>' +
  '<path d="M292,170 L322,161" fill="none" stroke="var(--brass)" stroke-width="3"/>' +
  // rudder sail, cog and pusher propeller
  '<path d="M200,200 L166,234 Q190,238 220,226 Z" fill="var(--env2)"/>' +
  '<path d="M200,200 L180,235 M200,200 L200,232" fill="none" stroke-width="1.2"/>' +
  '<circle class="cog" cx="200" cy="200" r="8" fill="none" stroke="var(--brass)" stroke-width="4" stroke-dasharray="4 2.5"/>' +
  '<path d="M131,186 L112,186" fill="none" stroke="var(--brass)" stroke-width="4"/>' +
  '<g class="prop" fill="var(--brass)"><ellipse cx="110" cy="170" rx="5" ry="16"/><ellipse cx="110" cy="202" rx="5" ry="16"/></g>' +
  '<circle cx="110" cy="186" r="5" fill="var(--env2)"/>' +
  "</g>" +
  // lit windows and bow lantern
  '<g fill="var(--glow)">' +
  '<circle cx="163" cy="190" r="5"/><circle cx="188" cy="190" r="5"/><circle cx="220" cy="190" r="5"/><circle cx="245" cy="190" r="5"/><circle cx="268" cy="188" r="4"/>' +
  '<rect x="194" y="156" width="9" height="8"/><rect x="212" y="156" width="9" height="8"/><rect x="230" y="156" width="9" height="8"/>' +
  '<circle cx="324" cy="166" r="6"/><circle class="halo" cx="324" cy="166" r="13" opacity=".25"/></g>' +
  // steam from the stack
  '<g fill="var(--steam)">' +
  '<circle class="puff" cx="152" cy="136" r="9"/><circle class="puff" cx="152" cy="136" r="9"/>' +
  '<circle class="puff" cx="152" cy="136" r="9"/><circle class="puff" cx="152" cy="136" r="9"/></g>' +
  "</svg>"

const page = window as unknown as Record<string, unknown>

if (!page.__quartzAirshipStarted) {
  page.__quartzAirshipStarted = true

  const ship = document.createElement("div")
  ship.id = "kohi-airship"
  ship.setAttribute("aria-hidden", "true")
  ship.innerHTML = ART
  document.documentElement.appendChild(ship)

  const still = window.matchMedia("(prefers-reduced-motion: reduce)")
  const now = () => performance.now() / 1000
  let origin = now() - HEAD_START

  // Where the ship is right now, from the time alone
  const place = () => {
    const width = ship.offsetWidth
    const span = window.innerWidth + 2 * width
    const t = now() - origin
    const lap = CROSSING + REST
    const u = still.matches ? 0.62 : (t % lap) / CROSSING
    const leftward = !still.matches && Math.floor(t / lap) % 2 === 1
    const travelled = u * span - width
    const x = leftward ? window.innerWidth - travelled - width : travelled
    const bob = still.matches ? 0 : 4 * Math.sin((t * Math.PI * 2) / 11)
    // fade it back while it is behind the page's writing, so the words stay easy to read
    const text = document.querySelector(".center article")?.getBoundingClientRect()
    const top = ship.offsetTop + bob
    let covered = 0
    if (text && text.top < top + ship.offsetHeight && text.bottom > top) {
      covered = Math.max(0, Math.min(x + width, text.right) - Math.max(x, text.left)) / width
    }
    ship.style.setProperty("--clear", (1 - 0.7 * covered).toFixed(3))
    ship.style.visibility = u <= 1 ? "visible" : "hidden"
    ship.style.transform = `translate3d(${x.toFixed(2)}px, ${bob.toFixed(2)}px, 0)`
    ship.classList.toggle("leftward", leftward)
  }

  const loop = () => {
    place()
    if (!still.matches) window.requestAnimationFrame(loop)
  }

  page.quartzAirshipFly = (from = 0) => {
    origin = now() - from * CROSSING
    place()
  }

  window.addEventListener("resize", place)
  still.addEventListener("change", loop)
  loop()
}
