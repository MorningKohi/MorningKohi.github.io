// A small low-poly 3D AW159 Wildcat now and then flies low over the mountains (light mode only).
//
// The model (flat-shaded triangles), its camouflage, the spinning rotors and the navigation lights are
// defined here; the 3D renderer, the flight planner (every flight is random and always stays inside the
// window) and the scheduler are shared with the jet in flyby.ts. The helicopter is slower than the jet,
// leans its nose down when it moves, bobs a little and sometimes hovers. It fades away into the haze.
// Run `quartzHeliFly()` in the browser console to see one at once; also accepts "uturn", "sweep",
// "weave" or "hover".

import { Aircraft, Builder, Geo, RGB, V3, dot, mul, norm, register } from "./flyby"

// ---------------------------------------------------------------- the model
// Axes: x forward (nose at +5.6), y up, z to starboard. Units are metres.
const PAL = {
  light: [152, 160, 168] as RGB,
  mid: [114, 122, 133] as RGB,
  dark: [80, 87, 98] as RGB,
  belly: [170, 176, 183] as RGB,
  glass: [30, 42, 68] as RGB,
  glint: [70, 88, 126] as RGB,
  radome: [200, 204, 208] as RGB,
  turret: [72, 76, 84] as RGB,
  intake: [26, 28, 34] as RGB,
  tyre: [32, 32, 36] as RGB,
  strut: [124, 128, 136] as RGB,
}

// Camouflage: angular patches of grey, darker on top and lighter underneath, picked per face
function camo(s: number, k: number): RGB {
  const h = (Math.imul(s + 1, 2654435761) ^ Math.imul(k + 5, 40503)) >>> 0
  const v = h % 10
  if (k <= 2) return v < 5 ? PAL.dark : v < 8 ? PAL.mid : PAL.light
  if (k === 3 || k === 7) return v < 3 ? PAL.dark : v < 6 ? PAL.mid : PAL.light
  return v < 2 ? PAL.mid : v < 6 ? PAL.light : PAL.belly
}

// An eight-sided section: [x, width, height, centre height]. Face k faces the direction 45° x (k + 1),
// measured from starboard (+z) towards up: 0 upper starboard, 1 top, 2 upper port, 3 port, 4 lower
// port, 5 bottom, 6 lower starboard, 7 starboard.
type Sec = [number, number, number, number]
const ring = ([x, w, h, yc]: Sec): V3[] =>
  Array.from({ length: 8 }, (_, k) => {
    const a = ((22.5 + 45 * k) * Math.PI) / 180
    const s = 1 / Math.cos(Math.PI / 8)
    return [x, yc + (h / 2) * Math.sin(a) * s, (w / 2) * Math.cos(a) * s] as V3
  })

function loft(b: Builder, secs: Sec[], colour: (s: number, k: number) => RGB) {
  const rings = secs.map(ring)
  for (let s = 0; s < secs.length - 1; s++) {
    const inside: V3 = [(secs[s][0] + secs[s + 1][0]) / 2, (secs[s][3] + secs[s + 1][3]) / 2, 0]
    for (let k = 0; k < 8; k++) b.quad(rings[s][k], rings[s][(k + 1) % 8], rings[s + 1][(k + 1) % 8], rings[s + 1][k], colour(s, k), inside)
  }
}

function wheel(b: Builder, x: number, y: number, z: number, r: number, width: number) {
  const at = (zz: number) =>
    Array.from({ length: 8 }, (_, k) => [x + r * Math.cos((k * Math.PI) / 4), y + r * Math.sin((k * Math.PI) / 4), zz] as V3)
  const A = at(z - width / 2)
  const B = at(z + width / 2)
  const c: V3 = [x, y, z]
  for (let k = 0; k < 8; k++) {
    const k2 = (k + 1) % 8
    b.quad(A[k], A[k2], B[k2], B[k], PAL.tyre, c)
    b.tri([x, y, z + width / 2], B[k], B[k2], PAL.strut, c)
    b.tri([x, y, z - width / 2], A[k], A[k2], PAL.strut, c)
  }
}

function buildWildcat(b: Builder) {
  const { tri, quad, box } = b

  // fuselage, from the nose back along the tail boom
  const fuselage: Sec[] = [
    [5.6, 0.35, 0.35, 0.05],
    [4.8, 1.45, 1.1, 0.12],
    [3.3, 1.95, 1.85, 0.5],
    [1.1, 2.1, 2.0, 0.55],
    [-1.2, 2.0, 1.95, 0.5],
    [-2.9, 1.35, 1.35, 0.7],
    [-4.8, 0.7, 0.85, 0.95],
    [-7.4, 0.42, 0.55, 1.15],
  ]
  loft(b, fuselage, (s, k) => {
    if (s === 0) return PAL.light
    if (s === 1 && k <= 2) return k === 1 ? PAL.glint : PAL.glass // the windscreen
    if (s === 2 && (k === 0 || k === 2)) return PAL.glass // roof windows
    return camo(s, k)
  })

  // side windows of the cockpit door and the cabin
  for (const s of [1, -1]) {
    const z = 1.04 * s
    const w = (x0: number, x1: number, y0: number, y1: number, col: RGB) =>
      quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], col, [(x0 + x1) / 2, (y0 + y1) / 2, 0], -0.8)
    w(2.1, 3.1, 0.22, 0.88, PAL.glass)
    w(-0.1, 1.0, 0.25, 0.8, PAL.glint)
  }

  // the radar dome under the nose, and the sensor turret on top of it
  loft(
    b,
    [
      [5.4, 0.3, 0.25, -0.5],
      [4.8, 1.2, 0.75, -0.62],
      [3.6, 1.45, 0.85, -0.68],
      [2.4, 1.0, 0.55, -0.6],
      [1.8, 0.5, 0.3, -0.55],
    ],
    () => PAL.radome
  )
  loft(
    b,
    [
      [5.4, 0.2, 0.2, 0.42],
      [5.05, 0.64, 0.64, 0.42],
      [4.7, 0.2, 0.2, 0.42],
    ],
    () => PAL.turret
  )

  // engine cowling, with a dark intake at the front, the rotor head fairing and the mast
  box(-3.1, 0.5, 1.2, 1.85, -0.78, 0.78, PAL.light, PAL.intake)
  box(-3.6, -3.1, 1.2, 1.6, -0.5, 0.5, PAL.mid)
  box(0.4, 1.6, 1.4, 1.95, -0.65, 0.65, PAL.mid)
  box(0.35, 0.75, 1.9, 2.4, -0.2, 0.2, PAL.dark)
  box(0.2, 0.9, 2.36, 2.56, -0.3, 0.3, PAL.dark)

  // tall tail fin (two sides, three patches each), the end of the boom, the tailplane and its end plate
  box(-8.0, -7.3, 0.85, 2.2, -0.14, 0.14, PAL.mid)
  const A: V3 = [-5.2, 1.05, 0], B: V3 = [-7.0, 3.0, 0], C: V3 = [-8.0, 3.05, 0], D: V3 = [-7.9, 1.0, 0]
  const E: V3 = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, 0]
  for (const s of [1, -1]) {
    const z = (p: V3): V3 => [p[0], p[1], 0.07 * s]
    const hint: V3 = [-6.5, 2, -0.4 * s]
    tri(z(E), z(B), z(C), PAL.light, hint)
    tri(z(A), z(E), z(C), PAL.dark, hint)
    tri(z(A), z(C), z(D), PAL.mid, hint)
  }
  box(-7.4, -6.2, 0.95, 1.05, -1.9, 0, PAL.mid)
  box(-7.4, -6.2, 0.4, 1.6, -2.0, -1.9, PAL.dark)

  // stub wings with the main wheels, and a nose wheel
  for (const s of [1, -1]) {
    const z0 = s > 0 ? 0.95 : -1.4
    const z1 = s > 0 ? 1.4 : -0.95
    box(-1.7, 0.3, -0.95, -0.3, z0, z1, PAL.dark)
    const zc = 1.2 * s
    box(-0.8, -0.6, -1.55, -0.95, zc - 0.07, zc + 0.07, PAL.strut)
    wheel(b, -0.7, -1.62, 1.2 * s, 0.36, 0.26)
  }
  box(2.95, 3.05, -1.4, -0.55, -0.07, 0.07, PAL.strut)
  wheel(b, 3.0, -1.5, 0, 0.32, 0.24)
}

// ---------------------------------------------------------------- lighting
const LIGHT = norm([-0.35, 0.8, -0.5]) // towards the light: above, left, from the viewer's side

function shade(n: V3, base: RGB): RGB {
  const lit = 0.66 + 0.46 * Math.max(0, dot(n, LIGHT))
  // a warm tint from the low sun, a touch of blue in the shade
  return [base[0] * lit * 1.04 + 4, base[1] * lit * 0.99 + 3, base[2] * lit * 0.95 + 8]
}

// ---------------------------------------------------------------- rotors and lights
// A spinning rotor: a faint disc, and blades with a motion-blur trail behind each one.
function rotor(ctx: CanvasRenderingContext2D, g: Geo, centre: V3, plane: "xz" | "xy", radius: number, blades: number, phase: number) {
  const c = g.toWorld(centre)
  const e1 = g.dirWorld([1, 0, 0])
  const e2 = g.dirWorld(plane === "xz" ? [0, 0, 1] : [0, 1, 0])
  const at = (a: number, r: number): [number, number] | null => {
    const p = add3(c, add3(mul(e1, r * Math.cos(a)), mul(e2, r * Math.sin(a))))
    return p[2] > 1 ? g.screen(p) : null
  }
  ctx.save()
  ctx.globalAlpha = g.alpha
  // the disc
  ctx.beginPath()
  let started = false
  for (let i = 0; i <= 32; i++) {
    const q = at((i / 32) * Math.PI * 2, radius)
    if (!q) continue
    if (!started) ctx.moveTo(q[0], q[1])
    else ctx.lineTo(q[0], q[1])
    started = true
  }
  ctx.closePath()
  ctx.fillStyle = "rgba(58,66,80,0.045)"
  ctx.fill()
  ctx.strokeStyle = "rgba(58,66,80,0.1)"
  ctx.lineWidth = 0.7
  ctx.stroke()
  // the blades, each drawn several times a little behind itself
  const trail = [
    [0, 0.5],
    [0.14, 0.32],
    [0.28, 0.21],
    [0.42, 0.13],
    [0.56, 0.07],
  ]
  const half = 0.078 // wide enough that neighbouring copies overlap into one smooth sweep
  for (const [back, a] of trail) {
    for (let k = 0; k < blades; k++) {
      const ang = phase - back + (k * Math.PI * 2) / blades
      const p0 = at(ang, radius * 0.1)
      const p1 = at(ang - half, radius)
      const p2 = at(ang + half, radius)
      if (!p0 || !p1 || !p2) continue
      ctx.fillStyle = `rgba(34,40,52,${a})`
      ctx.beginPath()
      ctx.moveTo(p0[0], p0[1])
      ctx.lineTo(p1[0], p1[1])
      ctx.lineTo(p2[0], p2[1])
      ctx.closePath()
      ctx.fill()
    }
  }
  ctx.restore()
}
const add3 = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]

// A small glowing light; hidden when the side it sits on faces away from the viewer
function light(ctx: CanvasRenderingContext2D, g: Geo, at: V3, normal: V3, colour: string, size: number) {
  const p = g.toWorld(at)
  if (p[2] <= 1 || dot(g.dirWorld(normal), mul(p, -1)) <= 0) return
  const [x, y] = g.screen(p)
  if (g.unit < 2.2) return // too small to see a light
  const r = Math.max(0.8, size * g.unit)
  ctx.save()
  ctx.globalAlpha = g.alpha
  const grad = ctx.createRadialGradient(x, y, 0, x, y, r * 2.6)
  grad.addColorStop(0, colour)
  grad.addColorStop(0.45, colour)
  grad.addColorStop(1, "rgba(255,255,255,0)")
  ctx.fillStyle = grad
  ctx.beginPath()
  ctx.arc(x, y, r * 2.6, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

const TAIL_ROTOR: V3 = [-7.7, 2.2, 0.28]

function extras(ctx: CanvasRenderingContext2D, g: Geo, phase: "before" | "after") {
  // the tail rotor is on the starboard side: in front of the tail if that side faces us, behind it if not
  const tc = g.toWorld(TAIL_ROTOR)
  const starboardVisible = dot(g.dirWorld([0, 0, 1]), mul(tc, -1)) > 0
  if ((phase === "after") === starboardVisible) rotor(ctx, g, TAIL_ROTOR, "xy", 1.1, 4, g.time * 47)
  if (phase !== "after") return
  rotor(ctx, g, [0.55, 2.46, 0], "xz", 6.4, 4, g.time * 27)
  light(ctx, g, [4.3, 0.35, 0.78], [0, 0, 1], "rgba(60,230,110,0.95)", 0.09)
  light(ctx, g, [4.3, 0.35, -0.78], [0, 0, -1], "rgba(255,70,70,0.95)", 0.09)
  if (g.time % 1.3 < 0.12) light(ctx, g, [-7.9, 3.1, 0], [0, 1, 0], "rgba(255,255,255,0.95)", 0.14)
}

// ---------------------------------------------------------------- the aircraft
const wildcat: Aircraft = {
  command: "quartzHeliFly",
  theme: "light",
  length: 15,
  extent: 8,
  nearPx: [0.05, 0.078],
  tempo: 1.35,
  kinds: [
    ["uturn", 0.25],
    ["sweep", 0.3],
    ["weave", 0.2],
    ["hover", 0.25],
  ],
  spark: 0,
  heading: "held",
  bankGain: 0.5,
  bankMax: 0.42,
  pitchDown: 0.13,
  bobMetres: 0.25,
  gapSeconds: [38, 90], // a helicopter about every minute
  build: buildWildcat,
  shade,
  extras,
}

register(wildcat)
