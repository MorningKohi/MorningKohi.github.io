// A low-poly 3D steampunk airship that drifts slowly across the far distance, in both themes.
//
// The model, its two liveries and its details are defined here; the 3D renderer is the one the jet and
// helicopter use (flyby.ts). Its place in the layers is in quartz/styles/custom.scss (#kohi-airship).
// The canvas is added to <html>, not to <body>, so Quartz's page-to-page navigation leaves it alone, and
// it keeps one clock, so switching theme never restarts its flight.
//
// Console helper on the page: quartzAirshipFly(from) starts a new crossing; from is 0 (at the edge) to 1.

import { Aircraft, Builder, Geo, RGB, Tri, V3, dot, drawAircraft, newBuilder, norm } from "./flyby"

const CROSSING = 180 // seconds for one crossing of the window
const REST = 90 // seconds out of sight before it comes back the other way
const TURN_IN = 0.42 // radians: as it arrives the nose is turned towards the viewer...
const TURN_OUT = -0.36 // ...and as it leaves, away, so the tail shows

// ---------------------------------------------------------------- the two liveries
type Theme = "dark" | "light"
type Palette = {
  hull: RGB
  hull2: RGB
  belly: RGB
  brass: RGB
  cabin: RGB
  dark: RGB
  glow: RGB
  cup: string
  disc: string
  steam: string
}

const PALETTES: Record<Theme, Palette> = {
  dark: {
    hull: [112, 108, 138],
    hull2: [100, 97, 128],
    belly: [70, 68, 96],
    brass: [200, 146, 88],
    cabin: [74, 66, 88],
    dark: [34, 32, 46],
    glow: [255, 204, 122],
    cup: "#f0c48a",
    disc: "#28243a",
    steam: "200,196,224",
  },
  light: {
    hull: [226, 205, 180],
    hull2: [212, 189, 165],
    belly: [150, 108, 96],
    brass: [176, 104, 52],
    cabin: [112, 72, 66],
    dark: [60, 38, 36],
    glow: [255, 240, 188],
    cup: "#fff1d6",
    disc: "#6e3f36",
    steam: "255,244,236",
  },
}

// ---------------------------------------------------------------- the model
// Axes as in jet.inline.ts: x forward, y up. The side at -z faces the viewer when it flies to the right,
// the side at +z when it flies to the left. Units are metres.

// hull profile [x, radius]; the narrow pairs are the two brass bands
const HULL: [number, number][] = [
  [31, 0],
  [29.6, 1.5],
  [27, 3.5],
  [22, 6],
  [17.2, 7.2],
  [16, 7.42],
  [9, 8],
  [1, 8.1],
  [-8, 7.4],
  [-12.6, 6.6],
  [-13.8, 6.34],
  [-19, 5],
  [-25, 3],
  [-30, 1.3],
  [-32.5, 0],
]
const BANDS = new Set([0, 4, 9]) // segments painted brass: nose cap and two bands
const SIDES = 18
const LENGTH = 64
const DROP = 1.5 // how far the gondola hangs below the hull

const radius = (x: number) => {
  for (let i = 0; i < HULL.length - 1; i++) {
    const [x0, r0] = HULL[i]
    const [x1, r1] = HULL[i + 1]
    if (x <= x0 && x >= x1) return r0 + ((r1 - r0) * (x0 - x)) / (x0 - x1)
  }
  return 0
}

// points of a circle facing sideways (in the x-y plane, at depth z)
const disc = (x: number, y: number, z: number, r: number): V3[] =>
  Array.from({ length: 10 }, (_, i) => [
    x + r * Math.cos((i / 10) * 6.283),
    y + r * Math.sin((i / 10) * 6.283),
    z,
  ])

function build(b: Builder, P: Palette) {
  const { tri, quad, box } = b

  // gas bag
  const rings = HULL.map(([x, r]) =>
    Array.from({ length: SIDES }, (_, k): V3 => {
      const a = (k / SIDES) * Math.PI * 2
      return [x, r * Math.sin(a), r * Math.cos(a)]
    }),
  )
  for (let s = 0; s < HULL.length - 1; s++) {
    const inside: V3 = [(HULL[s][0] + HULL[s + 1][0]) / 2, 0, 0]
    for (let k = 0; k < SIDES; k++) {
      const mid = ((k + 0.5) / SIDES) * Math.PI * 2
      const col = BANDS.has(s)
        ? P.brass
        : Math.sin(mid) < -0.3
          ? P.belly
          : (s + k) % 2
            ? P.hull
            : P.hull2
      const n = (k + 1) % SIDES
      quad(rings[s][k], rings[s][n], rings[s + 1][n], rings[s + 1][k], col, inside)
    }
  }

  // X-shaped tail: four swept fins with a brass trailing edge
  for (const deg of [42, 138, 222, 318]) {
    const a = (deg * Math.PI) / 180
    const out = (x: number, d: number, t: number): V3 => [
      x,
      d * Math.sin(a) + t * Math.cos(a),
      d * Math.cos(a) - t * Math.sin(a),
    ]
    for (const s of [1, -1]) {
      const t = 0.18 * s
      const hint = out(-26, 7, -2 * s)
      quad(
        out(-16, 4.6, t),
        out(-27.5, 12.4, t),
        out(-31.5, 12.4, t),
        out(-28.5, 2, t),
        P.belly,
        hint,
      )
      const e = t * 1.6
      quad(
        out(-31.5, 12.4, e),
        out(-33, 12.4, e),
        out(-30.2, 2, e),
        out(-28.5, 2, e),
        P.brass,
        hint,
      )
    }
  }

  // gondola: one smooth pod under the belly, on two short struts
  const pod: [number, number, number, number][] = [
    // x, half width, top, bottom
    [15, 0.2, -7.4, -8.2],
    [12, 2.2, -6.8, -10.8],
    [7, 3, -7, -12.3],
    [-3, 3, -7, -12.3],
    [-8, 2.3, -6.6, -11.4],
    [-12.5, 0.8, -5.8, -9],
  ]
  const sec = pod.map(([x, w, top, bottom]): V3[] => {
    const t = top - DROP
    const l = bottom - DROP
    const h = t - l
    return [
      [x, t, -w * 0.8],
      [x, t - h * 0.3, -w],
      [x, l + h * 0.2, -w * 0.9],
      [x, l, -w * 0.45],
      [x, l, w * 0.45],
      [x, l + h * 0.2, w * 0.9],
      [x, t - h * 0.3, w],
      [x, t, w * 0.8],
    ]
  })
  for (let s = 0; s < pod.length - 1; s++) {
    const inside: V3 = [(pod[s][0] + pod[s + 1][0]) / 2, (pod[s][2] + pod[s][3]) / 2 - DROP, 0]
    for (let k = 0; k < 8; k++) {
      const n = (k + 1) % 8
      const col = k === 2 || k === 4 ? P.brass : k === 3 ? P.dark : P.cabin
      quad(sec[s][k], sec[s][n], sec[s + 1][n], sec[s + 1][k], col, inside)
    }
  }
  for (const x of [6, -5]) box(x - 0.5, x + 0.5, -9, -7.2, -0.7, 0.7, P.brass)

  // windows, on both sides
  for (const side of [-1, 1]) {
    // a flat polygon on the gondola's side; z is its half width there
    const flat = (pts: V3[], col: RGB, emit: boolean, bias: number) => {
      const q = pts.map(([x, y, z]): V3 => [x, y - DROP, z * side])
      const inside: V3 = [q[0][0], -9 - DROP, 0]
      for (let i = 1; i < q.length - 1; i++) tri(q[0], q[i], q[i + 1], col, inside, emit, bias)
    }
    // bridge window: one long strip, wrapping towards the front
    flat(
      [
        [11.6, -8.2, 2.55],
        [7, -8.3, 3.12],
        [7, -9.6, 3.12],
        [11.2, -9.5, 2.55],
      ],
      P.glow,
      true,
      -2.5,
    )
    flat(
      [
        [6.6, -8.3, 3.12],
        [2.4, -8.3, 3.12],
        [2.4, -9.6, 3.12],
        [6.6, -9.6, 3.12],
      ],
      P.glow,
      true,
      -2.5,
    )
    // three brass-rimmed portholes
    for (const x of [-0.6, -3.6, -6.6]) {
      const w = x < -3 ? 3.12 - (-3 - x) * 0.14 : 3.12
      flat(disc(x, -9.2, w, 1.05), P.brass, false, -2.4)
      flat(disc(x, -9.2, w + 0.05, 0.66), P.glow, true, -2.5)
    }
  }

  // two ducted fans on short pylons
  for (const s of [-1, 1]) {
    const c: V3 = [-17, -8.2, 8.6 * s]
    quad(
      [-15, -4, 3.6 * s],
      [-18.5, -3.4, 3.2 * s],
      [-18.4, -7.4, 6.2 * s],
      [-15.8, -7.6, 6.2 * s],
      P.brass,
      [-17, -9, 4 * s],
    )
    const ring = (x: number, r: number) =>
      Array.from({ length: 14 }, (_, k): V3 => [
        x,
        c[1] + r * Math.sin((k / 14) * 6.283),
        c[2] + r * Math.cos((k / 14) * 6.283),
      ])
    const front = ring(-15.4, 3.1)
    const waist = ring(-16.2, 3.5)
    const rear = ring(-19, 2.8)
    const frontIn = ring(-15.4, 2.55)
    const rearIn = ring(-19, 2.3)
    for (let k = 0; k < 14; k++) {
      const n = (k + 1) % 14
      const a = ((k + 0.5) / 14) * 6.283
      const far: V3 = [-17, c[1] + 9 * Math.sin(a), c[2] + 9 * Math.cos(a)]
      quad(front[k], front[n], waist[n], waist[k], P.brass, c)
      quad(waist[k], waist[n], rear[n], rear[k], P.cabin, c)
      quad(front[k], front[n], frontIn[n], frontIn[k], P.brass, [-24, c[1], c[2]])
      quad(frontIn[k], frontIn[n], rearIn[n], rearIn[k], P.dark, far) // the inside of the duct
    }
  }

  box(-15, -11, -10.8, -9.8, -0.5, 0.5, P.brass, P.dark) // exhaust pipe
  box(3.85, 4.15, 7.9, 12.6, -0.15, 0.15, P.brass) // antenna for the beacon
}

// ---------------------------------------------------------------- lighting, steam, emblem, fans, lamps
const LIGHT = norm([-0.4, 0.8, -0.5]) // towards the light: above, left, from the viewer's side

function shade(theme: Theme) {
  return (n: V3, base: RGB): RGB => {
    const lit = Math.max(0, dot(n, LIGHT))
    const under = Math.max(0, -n[1])
    if (theme === "dark")
      return [
        base[0] * (0.42 + 0.66 * lit) + 14 * under,
        base[1] * (0.43 + 0.66 * lit) + 8 * under,
        base[2] * (0.52 + 0.68 * lit) + 12 * under,
      ]
    // the sunrise lights it warmly from below
    return [
      base[0] * (0.62 + 0.46 * lit) + 34 * under,
      base[1] * (0.56 + 0.46 * lit) + 10 * under,
      base[2] * (0.56 + 0.42 * lit),
    ]
  }
}

function extras(P: Palette) {
  return (ctx: CanvasRenderingContext2D, g: Geo, phase: "before" | "after") => {
    const { toWorld, screen, time, unit, F } = g
    const side = F[0] >= 0 ? -1 : 1 // which side of the model faces the viewer
    const at = (m: V3) => screen(toWorld(m))
    const soft = (m: V3, r: number, color: string, a: number) => {
      const [x, y] = at(m)
      const R = r * unit
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, R)
      gradient.addColorStop(0, `rgba(${color},${a})`)
      gradient.addColorStop(1, `rgba(${color},0)`)
      ctx.fillStyle = gradient
      ctx.beginPath()
      ctx.arc(x, y, R, 0, Math.PI * 2)
      ctx.fill()
    }
    const path = (pts: V3[], close = false) => {
      ctx.beginPath()
      pts.forEach((p, i) => (i ? ctx.lineTo(...at(p)) : ctx.moveTo(...at(p))))
      if (close) ctx.closePath()
    }
    ctx.save()

    if (phase === "before") {
      // steam trailing far behind
      for (let i = 0; i < 7; i++) {
        const k = (i + ((time * 0.25) % 1)) / 7
        soft([-20 - 30 * k, -10.3 + 5 * k, 0], 1.2 + 3.4 * k, P.steam, 0.42 * (1 - k))
      }
      ctx.restore()
      return
    }

    // a point on the hull's skin, on the side we see
    const skin = (x: number, y: number): V3 => {
      const r = radius(x) * 1.012
      return [x, y, side * Math.sqrt(Math.max(0, r * r - y * y))]
    }
    // copper pinstripe along the flank
    ctx.strokeStyle = `rgb(${P.brass.join(",")})`
    ctx.lineWidth = Math.max(0.6, 0.45 * unit)
    path(Array.from({ length: 41 }, (_, i) => skin(27 - (i * 52) / 40, -1.9)))
    ctx.stroke()

    // coffee-cup emblem
    const R = 4.5
    const cx = 3
    const cy = 1.6
    ctx.fillStyle = P.disc
    path(
      Array.from({ length: 28 }, (_, i) =>
        skin(cx + R * Math.cos((i / 28) * 6.283), cy + R * Math.sin((i / 28) * 6.283)),
      ),
      true,
    )
    ctx.fill()
    ctx.lineWidth = Math.max(0.6, 0.55 * unit)
    ctx.stroke()
    // dx runs left to right on the screen, so the cup reads the same way flying either direction
    const q = (dx: number, dy: number) => skin(cx - side * dx, cy + dy)
    ctx.fillStyle = P.cup
    path(
      [q(-2.3, 0.6), q(1.5, 0.6), q(1.3, -1.3), q(0.5, -2.4), q(-1.3, -2.4), q(-2.1, -1.3)],
      true,
    )
    ctx.fill()
    ctx.strokeStyle = P.cup
    ctx.lineCap = "round"
    ctx.lineWidth = Math.max(0.5, 0.45 * unit)
    path([q(1.5, 0.1), q(2.6, 0.1), q(2.8, -0.7), q(2.2, -1.4), q(1.3, -1.4)])
    ctx.stroke()
    for (const dx of [-1.2, 0.3]) {
      path([q(dx, 1.3), q(dx - 0.4, 1.9), q(dx + 0.2, 2.6), q(dx - 0.2, 3.2)])
      ctx.stroke()
    }

    // the near fan's spinning blades, in whichever end of the duct we can see
    const [x, r] = F[2] <= 0 ? [-15.8, 2.45] : [-19, 2.2]
    const hub: V3 = [x, -8.2, 8.6 * side]
    const blade = (d: number, a: number): V3 => [
      x,
      hub[1] + d * Math.sin(a),
      hub[2] + d * Math.cos(a),
    ]
    ctx.fillStyle = `rgba(${P.steam},0.14)`
    path(
      Array.from({ length: 16 }, (_, i) => blade(r, (i / 16) * 6.283)),
      true,
    )
    ctx.fill()
    ctx.fillStyle = `rgba(${P.steam},0.45)`
    for (let k = 0; k < 4; k++) {
      const a = time * 14 + (k * Math.PI) / 2
      path([hub, blade(r * 0.95, a), blade(r * 0.95, a + 0.35)], true)
      ctx.fill()
    }
    soft(hub, 0.8, "255,214,150", 0.9)

    // lamp at the front of the gondola, and the windows' light spilling out
    soft([15.2, -9.3, 0], 3.4, "255,204,122", 0.55)
    soft([15.2, -9.3, 0], 0.9, "255,240,200", 1)
    soft([5, -10.5, 3.2 * side], 6, "255,204,122", 0.16)
    // slow red beacon, like the radio mast
    const on = 0.35 + 0.65 * Math.pow(Math.max(0, Math.sin(time * 2.2)), 4)
    soft([4, 12.8, 0], 2.6, "255,70,60", 0.55 * on)
    soft([4, 12.8, 0], 0.7, "255,120,100", on)
    ctx.restore()
  }
}

// ---------------------------------------------------------------- flying it
type Look = Pick<Aircraft, "shade" | "extras"> & { model: Tri[] }

const page = window as unknown as Record<string, unknown>

if (!page.__quartzAirshipStarted) {
  page.__quartzAirshipStarted = true

  const ship = document.createElement("canvas")
  ship.id = "kohi-airship"
  ship.setAttribute("aria-hidden", "true")
  document.documentElement.appendChild(ship)
  const ctx = ship.getContext("2d")

  const looks: Partial<Record<Theme, Look>> = {}
  const lookFor = (theme: Theme): Look => {
    let look = looks[theme]
    if (!look) {
      const b = newBuilder()
      build(b, PALETTES[theme])
      look = looks[theme] = { model: b.tris, shade: shade(theme), extras: extras(PALETTES[theme]) }
    }
    return look
  }

  // length is how long the ship appears on screen, in pixels; the canvas is 1.8 times as wide
  const draw = (length: number, yaw: number, leftward: boolean, time: number) => {
    if (!ctx) return
    const w = ship.offsetWidth
    const h = ship.offsetHeight
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    if (ship.width !== Math.round(w * dpr) || ship.height !== Math.round(h * dpr)) {
      ship.width = Math.round(w * dpr)
      ship.height = Math.round(h * dpr)
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)
    const theme =
      document.documentElement.getAttribute("saved-theme") === "light" ? "light" : "dark"
    const look = lookFor(theme)
    const z = 240
    const f = (length * z) / LENGTH
    // seen from a little below
    const cam = { w, h, f, cx: w / 2, yh: h / 2 + f * 0.09 }
    const nose: V3 = [(leftward ? -1 : 1) * Math.cos(yaw), 0, -Math.sin(yaw)]
    drawAircraft(ctx, cam, look, look.model, [0, 0.09 * z, z], nose, 0, 0, time, 1)
  }

  const still = window.matchMedia("(prefers-reduced-motion: reduce)")
  const now = () => performance.now() / 1000
  let origin = now() // at first it is just out of sight, and flies in from the left edge
  let drawn = 0

  // Where the ship is right now, from the time alone. `redraw` forces the picture to be painted again.
  const place = (redraw = false) => {
    const width = ship.offsetWidth
    const length = width / 1.8
    const t = now() - origin
    const lap = CROSSING + REST
    const u = still.matches ? 0.62 : (t % lap) / CROSSING
    const leftward = !still.matches && Math.floor(t / lap) % 2 === 1
    // from its nose at one edge until the last of its steam has left the other
    const enter = -0.52 * length
    const travelled = enter + u * (window.innerWidth + 0.9 * length - enter)
    const centre = leftward ? window.innerWidth - travelled : travelled
    const bob = still.matches ? 0 : 4 * Math.sin((t * Math.PI * 2) / 11)

    // fade it back while it is behind the page's writing, so the words stay easy to read
    const text = document.querySelector(".center article")?.getBoundingClientRect()
    const middle = ship.offsetTop + ship.offsetHeight / 2 + bob
    let covered = 0
    if (text && text.top < middle + length * 0.25 && text.bottom > middle - length * 0.25) {
      const overlap =
        Math.min(centre + length / 2, text.right) - Math.max(centre - length / 2, text.left)
      covered = Math.max(0, overlap) / length
    }

    ship.style.setProperty("--clear", (1 - 0.7 * covered).toFixed(3))
    ship.style.visibility = u <= 1 ? "visible" : "hidden"
    ship.style.transform = `translate3d(${(centre - width / 2).toFixed(2)}px, ${bob.toFixed(2)}px, 0)`
    ship.classList.toggle("leftward", leftward)

    // the ship moves every frame; its fans, steam and beacon are repainted 30 times a second
    if (u <= 1 && (redraw || now() - drawn > 1 / 31)) {
      drawn = now()
      const yaw = TURN_IN + (TURN_OUT - TURN_IN) * u
      draw(length, yaw, leftward, still.matches ? 1.9 : now())
    }
  }

  const loop = () => {
    place()
    if (!still.matches) window.requestAnimationFrame(loop)
  }
  const repaint = () => place(true)

  page.quartzAirshipFly = (from = 0) => {
    origin = now() - from * CROSSING
    repaint()
  }

  window.addEventListener("resize", repaint)
  document.addEventListener("themechange", repaint)
  document.addEventListener("nav", repaint)
  still.addEventListener("change", loop)
  loop()
}
