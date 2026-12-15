// A small low-poly 3D Saab Gripen now and then flies low over the mountains (dark mode only).
//
// The model (about 165 flat-shaded triangles), the camouflage and the blue afterburner are defined
// here; the 3D renderer, the flight planner (every flight is random and always stays inside the
// window) and the scheduler are shared with the helicopter in flyby.ts.
// Run `quartzJetFly()` in the browser console to see one at once; also accepts "uturn", "sweep" or "weave".

import { Aircraft, Builder, Geo, RGB, V3, add, dot, lerp3, mul, norm, register } from "./flyby"

// ---------------------------------------------------------------- the model
// Axes: x forward (nose at +7.2), y up, z to starboard. Units are metres, so the jet is 14.4 long.
const PAL = {
  dark: [68, 73, 84] as RGB,
  mid: [104, 111, 124] as RGB,
  light: [160, 166, 176] as RGB,
  nose: [212, 214, 219] as RGB,
  canopy: [30, 40, 70] as RGB,
  glint: [66, 82, 122] as RGB,
  intake: [40, 44, 54] as RGB,
  inlet: [20, 22, 28] as RGB,
  missile: [222, 225, 230] as RGB,
  nozzle: [36, 36, 42] as RGB,
  glow: [170, 210, 255] as RGB,
}

// Camouflage: angular patches of dark and light grey, picked per face
function camo(s: number, k: number): RGB {
  const h = (Math.imul(s + 1, 2654435761) ^ Math.imul(k + 3, 40503)) >>> 0
  const v = h % 10
  if (k === 3) return v < 7 ? PAL.light : PAL.mid
  if (k === 0) return v < 6 ? PAL.dark : v < 9 ? PAL.mid : PAL.light
  return v < 4 ? PAL.dark : v < 7 ? PAL.mid : PAL.light
}

function buildJet(b: Builder) {
  const { tri, quad, box } = b
  // fuselage: hexagonal sections [x, width, height, centre height]
  const sec: [number, number, number, number][] = [
    [7.2, 0, 0, 0],
    [6.2, 0.5, 0.5, 0],
    [4.8, 0.85, 0.85, 0.02],
    [3.2, 1.2, 1.0, 0.05],
    [1.0, 1.7, 1.05, 0],
    [-2.0, 1.55, 0.95, 0],
    [-5.0, 1.25, 0.85, 0],
    [-7.2, 0.95, 0.8, 0],
  ]
  const ring = ([x, w, h, yc]: [number, number, number, number]): V3[] =>
    [90, 30, -30, -90, -150, 150].map((deg) => {
      const r = (deg * Math.PI) / 180
      return [x, yc + (h / 2) * Math.sin(r), (w / 2) * Math.cos(r)] as V3
    })
  const rings = sec.map(ring)
  for (let s = 0; s < sec.length - 1; s++) {
    const inside: V3 = [(sec[s][0] + sec[s + 1][0]) / 2, 0, 0]
    for (let k = 0; k < 6; k++) {
      const col = s <= 1 ? PAL.nose : camo(s, k)
      quad(rings[s][k], rings[s][(k + 1) % 6], rings[s + 1][(k + 1) % 6], rings[s + 1][k], col, inside)
    }
  }
  const tail = rings[rings.length - 1]
  const tailC: V3 = [-7.2, 0, 0]
  for (let k = 0; k < 6; k++) tri(tailC, tail[k], tail[(k + 1) % 6], PAL.glow, [-4, 0, 0], true)

  // canopy
  const f: V3 = [4.5, 0.44, 0], l: V3 = [3.0, 0.5, -0.38], r: V3 = [3.0, 0.5, 0.38], rear: V3 = [1.2, 0.5, 0], top: V3 = [3.1, 0.95, 0]
  const ci: V3 = [3.0, 0.6, 0]
  tri(f, l, top, PAL.glint, ci)
  tri(f, top, r, PAL.canopy, ci)
  tri(l, rear, top, PAL.canopy, ci)
  tri(r, top, rear, PAL.canopy, ci)

  // air intakes along the sides, with a dark opening at the front
  for (const s of [-1, 1]) {
    const z0 = s > 0 ? 0.55 : -0.95, z1 = s > 0 ? 0.95 : -0.55
    box(-0.6, 2.6, -0.35, 0.15, z0, z1, PAL.intake, PAL.inlet)
  }

  // delta wings, with a missile at each tip
  for (const s of [1, -1]) {
    const P = (x: number, y: number, z: number): V3 => [x, y, z * s]
    const rle = P(1.0, -0.14, 0.7), tle = P(-1.8, -0.14, 4.2), tte = P(-3.3, -0.14, 4.2), rte = P(-5.4, -0.14, 0.7)
    const blo = (p: V3): V3 => [p[0], -0.26, p[2]]
    tri(rle, tle, tte, PAL.mid, [-2, -0.5, 2 * s])
    tri(rle, tte, rte, PAL.dark, [-2, -0.5, 2 * s])
    tri(blo(rle), blo(tle), blo(tte), [118, 125, 136], [-2, 0.5, 2 * s])
    tri(blo(rle), blo(tte), blo(rte), [140, 146, 156], [-2, 0.5, 2 * s])
    box(-3.5, -1.5, -0.3, -0.06, s > 0 ? 4.2 : -4.6, s > 0 ? 4.6 : -4.2, PAL.missile, PAL.nose)
    // canards beside the cockpit
    const crle = P(2.7, 0.1, 0.85), ctle = P(1.6, 0.1, 2.1), ctte = P(1.1, 0.1, 2.1), crte = P(1.0, 0.1, 0.85)
    const cb = (p: V3): V3 => [p[0], 0.04, p[2]]
    tri(crle, ctle, ctte, [62, 67, 77], [1.6, -0.3, 1.2 * s])
    tri(crle, ctte, crte, [62, 67, 77], [1.6, -0.3, 1.2 * s])
    tri(cb(crle), cb(ctle), cb(ctte), [92, 97, 108], [1.6, 0.4, 1.2 * s])
    tri(cb(crle), cb(ctte), cb(crte), [92, 97, 108], [1.6, 0.4, 1.2 * s])
  }

  // tall tail fin, two sides, split into three non-overlapping patches
  const A: V3 = [-1.6, 0.45, 0], B: V3 = [-4.3, 3.5, 0], C: V3 = [-5.5, 3.5, 0], D: V3 = [-5.9, 0.45, 0]
  const E = lerp3(B, A, 0.3)
  for (const s of [1, -1]) {
    const z = (p: V3): V3 => [p[0], p[1], 0.06 * s]
    const hint: V3 = [-4, 2, -0.5 * s]
    tri(z(E), z(B), z(C), PAL.light, hint)
    tri(z(A), z(E), z(C), PAL.dark, hint)
    tri(z(A), z(C), z(D), [96, 102, 113], hint)
  }
}

// ---------------------------------------------------------------- lighting and afterburner
const LIGHT = norm([-0.4, 0.8, -0.5]) // towards the light: above, left, from the viewer's side

function shade(n: V3, base: RGB, F: V3): RGB {
  const lit = 0.46 + 0.62 * Math.max(0, dot(n, LIGHT))
  const rim = Math.max(0, dot(n, mul(F, -1))) * 0.5 // faces that look back catch the afterburner
  return [base[0] * lit * 0.92 + 40 * rim, base[1] * lit * 0.96 + 90 * rim, base[2] * lit * 1.08 + 190 * rim]
}

function flame(ctx: CanvasRenderingContext2D, g: Geo) {
  const { F, time, alpha, toWorld, screen } = g
  const nozzle = toWorld([-7.2, 0, 0])
  const unit = g.cam.f / nozzle[2]
  const A = screen(nozzle)
  const flick = 1 + 0.07 * Math.sin(time * 61) + 0.04 * Math.sin(time * 37 + 1)
  const tip = add(nozzle, mul(F, -7 * flick))
  if (tip[2] <= 1) return
  const B = screen(tip)
  const wA = 1.25 * unit
  ctx.save()
  ctx.globalCompositeOperation = "lighter"
  ctx.globalAlpha = alpha
  const glow = ctx.createRadialGradient(A[0], A[1], 0, A[0], A[1], Math.max(1, 3 * unit))
  glow.addColorStop(0, "rgba(120,170,255,0.4)")
  glow.addColorStop(1, "rgba(60,100,255,0)")
  ctx.fillStyle = glow
  ctx.beginPath()
  ctx.arc(A[0], A[1], Math.max(1, 3 * unit), 0, Math.PI * 2)
  ctx.fill()
  const dx = B[0] - A[0]
  const dy = B[1] - A[1]
  const L = Math.hypot(dx, dy)
  if (L > 1) {
    const nx = -dy / L
    const ny = dx / L
    const cone = (w0: number, w1: number, reach: number, c0: string, c1: string) => {
      const bx = A[0] + dx * reach
      const by = A[1] + dy * reach
      const gr = ctx.createLinearGradient(A[0], A[1], bx, by)
      gr.addColorStop(0, c0)
      gr.addColorStop(1, c1)
      ctx.fillStyle = gr
      ctx.beginPath()
      ctx.moveTo(A[0] + (nx * w0) / 2, A[1] + (ny * w0) / 2)
      ctx.lineTo(bx + (nx * w1) / 2, by + (ny * w1) / 2)
      ctx.lineTo(bx - (nx * w1) / 2, by - (ny * w1) / 2)
      ctx.lineTo(A[0] - (nx * w0) / 2, A[1] - (ny * w0) / 2)
      ctx.closePath()
      ctx.fill()
    }
    cone(wA, wA * 0.12, 1, "rgba(150,200,255,0.9)", "rgba(50,90,255,0)")
    cone(wA * 0.45, wA * 0.05, 0.6, "rgba(255,255,255,0.95)", "rgba(170,225,255,0)")
    const ang = Math.atan2(dy, dx)
    ;[0.2, 0.4, 0.6].forEach((t, i) => {
      ctx.fillStyle = `rgba(235,248,255,${0.75 - i * 0.2})`
      ctx.beginPath()
      ctx.ellipse(A[0] + dx * t, A[1] + dy * t, Math.max(0.5, L * 0.045), Math.max(0.5, wA * 0.2 * (1 - t)), ang, 0, Math.PI * 2)
      ctx.fill()
    })
  }
  ctx.restore()
}

// ---------------------------------------------------------------- the aircraft
const jet: Aircraft = {
  command: "quartzJetFly",
  theme: "dark",
  length: 14.4,
  extent: 11,
  nearPx: [0.055, 0.085],
  tempo: 1,
  kinds: [
    ["uturn", 0.4],
    ["sweep", 0.4],
    ["weave", 0.2],
  ],
  spark: 0.8,
  heading: "velocity",
  bankGain: 1.5,
  bankMax: 1.05,
  pitchDown: 0,
  bobMetres: 0,
  gapSeconds: [32, 80], // about one jet a minute
  build: buildJet,
  shade,
  extras: (ctx, g, phase) => {
    // coming towards the viewer the flame points away and hides behind the body, so it is drawn first
    if ((phase === "before") === (g.F[2] <= 0)) flame(ctx, g)
  },
}

register(jet)
