// A small low-poly 3D Saab Gripen now and then flies low over the mountains (dark mode only).
//
// Everything is drawn here, on a transparent canvas behind the page: a model of about 165 flat-shaded
// triangles, rotated in 3D (yaw, pitch and bank follow the flight path), lit from above and shaded
// with a faint blue glow from the afterburner, then projected with perspective. Every flight is
// planned from fresh random numbers: where it appears, how high it flies, how it turns, where it
// disappears. The whole flight always stays inside the window: it appears as a tiny dot in the
// distance, turns across the screen and flies off into the distance again. Run `quartzJetFly()` in
// the browser console to see one at once; also accepts "uturn", "sweep" or "weave".

type V3 = [number, number, number]
type RGB = [number, number, number]
type Kind = "uturn" | "sweep" | "weave"
type Cam = { w: number; h: number; f: number; cx: number; yh: number }
type Path = { seconds: number; pos: V3[]; fwd: V3[]; bank: number[]; spark: boolean }

// ---------------------------------------------------------------- small maths helpers
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const len = (a: V3) => Math.hypot(a[0], a[1], a[2])
const norm = (a: V3): V3 => mul(a, 1 / (len(a) || 1))
const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const rand = (a: number, b: number) => a + Math.random() * (b - a)
const chance = (p: number) => Math.random() < p
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const smoother = (t: number) => {
  t = clamp(t)
  return t * t * t * (t * (t * 6 - 15) + 10)
}

// ---------------------------------------------------------------- the model
// Axes: x forward (nose at +7.2), y up, z to starboard. Units are metres, so the jet is 14.4 long.
type Tri = { a: V3; b: V3; c: V3; n: V3; col: RGB; emit: boolean }
const MODEL: Tri[] = []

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

// `inside` is any point inside the part; it makes every normal point outwards.
function tri(a: V3, b: V3, c: V3, col: RGB, inside: V3, emit = false) {
  const cr = cross(sub(b, a), sub(c, a))
  if (len(cr) < 1e-6) return
  let n = norm(cr)
  if (dot(n, sub(mul(add(add(a, b), c), 1 / 3), inside)) < 0) n = mul(n, -1)
  MODEL.push({ a, b, c, n, col, emit })
}
const quad = (a: V3, b: V3, c: V3, d: V3, col: RGB, inside: V3) => {
  tri(a, b, c, col, inside)
  tri(a, c, d, col, inside)
}
function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, col: RGB, front: RGB = col) {
  const p = (x: number, y: number, z: number): V3 => [x, y, z]
  const c: V3 = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2]
  quad(p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), p(x1, y0, z1), front, c)
  quad(p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0), col, c)
  quad(p(x0, y1, z0), p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0), col, c)
  quad(p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1), col, c)
  quad(p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0), p(x1, y0, z0), col, c)
  quad(p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1), col, c)
}

// Camouflage: angular patches of dark and light grey, picked per face
function camo(s: number, k: number): RGB {
  const h = (Math.imul(s + 1, 2654435761) ^ Math.imul(k + 3, 40503)) >>> 0
  const v = h % 10
  if (k === 3) return v < 7 ? PAL.light : PAL.mid
  if (k === 0) return v < 6 ? PAL.dark : v < 9 ? PAL.mid : PAL.light
  return v < 4 ? PAL.dark : v < 7 ? PAL.mid : PAL.light
}

function buildModel() {
  if (MODEL.length) return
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

// ---------------------------------------------------------------- flight planning
// Every flight is planned in screen terms so that it stays in view from start to end: it appears as a
// tiny dot in the distance, grows as it comes closer, makes its turn(s) across the screen, then flies
// off into the distance again and vanishes. Each candidate path is checked against the window edges,
// and a path that would leave the screen is thrown away and planned again.
const N = 300 // samples along a flight
const JET_LEN = 14.4
const EDGE = 8 // px kept free at the window edges

function finishPath(pos: V3[], seconds: number, spark: boolean): Path {
  const fwd: V3[] = pos.map((_, i) => norm(sub(pos[Math.min(N - 1, i + 1)], pos[Math.max(0, i - 1)])))
  // bank into the turn: proportional to how fast the heading changes
  const psi: number[] = []
  fwd.forEach((f, i) => {
    let a = Math.atan2(f[2], f[0])
    if (i > 0) while (a - psi[i - 1] > Math.PI) a -= 2 * Math.PI
    if (i > 0) while (a - psi[i - 1] < -Math.PI) a += 2 * Math.PI
    psi.push(a)
  })
  let bank = psi.map((_, i) => {
    const rate = (psi[Math.min(N - 1, i + 1)] - psi[Math.max(0, i - 1)]) / (2 / (N - 1)) / seconds
    return clamp(rate * 1.5, -1.05, 1.05)
  })
  for (let k = 0; k < 8; k++) bank = bank.map((_, i) => (bank[Math.max(0, i - 1)] + bank[i] * 2 + bank[Math.min(N - 1, i + 1)]) / 4)
  return { seconds, pos, fwd, bank, spark }
}

// Cubic Hermite curve through (times, values) with the given slopes
function hermite(ts: number[], vs: number[], ms: number[], t: number) {
  let i = 0
  while (i < ts.length - 2 && t > ts[i + 1]) i++
  const h = ts[i + 1] - ts[i]
  const s = clamp((t - ts[i]) / h)
  const s2 = s * s
  const s3 = s2 * s
  return (
    (2 * s3 - 3 * s2 + 1) * vs[i] + (s3 - 2 * s2 + s) * h * ms[i] + (-2 * s3 + 3 * s2) * vs[i + 1] + (s3 - s2) * h * ms[i + 1]
  )
}
// slopes that give a smooth curve through the points, at rest at both ends
function smoothSlopes(ts: number[], vs: number[]) {
  return vs.map((_, i) => (i === 0 || i === vs.length - 1 ? 0 : (vs[i + 1] - vs[i - 1]) / (ts[i + 1] - ts[i - 1])))
}

function tryPath(kind: Kind, cam: Cam, safe: boolean): Path {
  const { w, h, f, cx, yh } = cam
  const r = (a: number, b: number) => (safe ? (a + b) / 2 : rand(a, b))
  const d = !safe && chance(0.5) ? -1 : 1 // which way it sweeps across: 1 = left to right
  const nearPx = clamp(w * r(0.055, 0.085), 40, 108)
  const zN = (JET_LEN * f) / nearPx
  const zStart = (JET_LEN * f) / r(5, 8)
  const zEnd = (JET_LEN * f) / r(4.5, 7.5)
  const yMax = h * 0.878 - 16 // keep it above the mountains
  const yNear = Math.max(yh + 10, Math.min(yh + r(18, 80), yMax - 14))

  // the part near the viewer: two or three points (screen x, depth)
  let span: number, centre: number, T2: number, depths: number[]
  if (kind === "uturn") {
    span = w * r(0.18, 0.4)
    centre = w * r(0.32, 0.68)
    T2 = r(1.7, 2.6)
    depths = [zN, zN * r(0.9, 1.2)]
  } else if (kind === "sweep") {
    span = w * r(0.45, 0.66)
    centre = w * r(0.4, 0.6)
    T2 = r(2.8, 4)
    depths = [zN, zN * r(0.85, 1.5)]
  } else {
    span = w * r(0.4, 0.55)
    centre = w * r(0.4, 0.6)
    T2 = r(3.5, 5)
    depths = [zN, zN * r(1.3, 1.8), zN * r(0.85, 1.25)]
  }
  const n = depths.length
  const us = depths.map((_, i) => centre + d * span * (i / (n - 1) - 0.5) + (i > 0 && i < n - 1 ? rand(-0.05, 0.05) * w : 0))
  const lo = 0.14 * w
  const hi = 0.86 * w
  const uNear = us.map((u) => clamp(u, lo, hi))
  const yNears = depths.map(() => Math.min(yNear + r(-12, 12), yMax - 14))

  const T1 = r(3.3, 4.6)
  const T3 = r(3, 4.2)
  const ts = [0, ...uNear.map((_, i) => T1 + (T2 * i) / (n - 1)), T1 + T2 + T3]
  const uAll = [clamp(uNear[0] - d * r(0, 0.1) * w, 0.12 * w, 0.88 * w), ...uNear, clamp(uNear[n - 1] + d * r(-0.08, 0.14) * w, 0.12 * w, 0.88 * w)]
  const yAll = [yh + r(2, 12), ...yNears, yh - r(0, 45)]
  const lAll = [zStart, ...depths, zEnd].map(Math.log)
  const total = ts[ts.length - 1]

  const mu = smoothSlopes(ts, uAll)
  const my = smoothSlopes(ts, yAll)
  const ml = lAll.map(() => 0) // depth changes are slow in and slow out
  const pos: V3[] = []
  for (let k = 0; k < N; k++) {
    const t = (total * k) / (N - 1)
    const z = Math.exp(hermite(ts, lAll, ml, t))
    const u = hermite(ts, uAll, mu, t)
    const yS = hermite(ts, yAll, my, t)
    pos.push([((u - cx) * z) / f, ((yh - yS) * z) / f, z])
  }
  return finishPath(pos, total, safe || chance(0.8))
}

// Every point of the flight must be inside the window, with the whole jet (and a bit of flame) in view
function fits(path: Path, cam: Cam) {
  const yMax = cam.h * 0.878 - 16
  return path.pos.every((p) => {
    const z = p[2]
    const u = cam.cx + (cam.f * p[0]) / z
    const yS = cam.yh - (cam.f * p[1]) / z
    const ext = (11 * cam.f) / z
    return z > 40 && u - ext >= EDGE && u + ext <= cam.w - EDGE && yS <= yMax && yS >= 0
  })
}

function planPath(kind: Kind, cam: Cam): Path {
  for (let i = 0; i < 60; i++) {
    const path = tryPath(kind, cam, false)
    if (fits(path, cam)) return path
  }
  return tryPath("uturn", cam, true) // a plain, safe turn in the middle of the screen
}

// ---------------------------------------------------------------- drawing
const LIGHT = norm([-0.4, 0.8, -0.5]) // towards the light: above, left, from the viewer's side

function pose(path: Path, p: number) {
  const x = clamp(p) * (N - 1)
  const i = Math.min(N - 2, Math.floor(x))
  const t = x - i
  return {
    P: lerp3(path.pos[i], path.pos[i + 1], t),
    F: norm(lerp3(path.fwd[i], path.fwd[i + 1], t)),
    bank: path.bank[i] + (path.bank[i + 1] - path.bank[i]) * t,
  }
}

function drawJet(ctx: CanvasRenderingContext2D, cam: Cam, P: V3, F: V3, bank: number, time: number, alpha: number) {
  const W0 = norm(cross(F, [0, 1, 0]))
  const U0 = cross(W0, F)
  const cb = Math.cos(bank)
  const sb = Math.sin(bank)
  const W = add(mul(W0, cb), mul(U0, sb))
  const U = sub(mul(U0, cb), mul(W0, sb))
  const toWorld = (m: V3): V3 => add(P, add(mul(F, m[0]), add(mul(U, m[1]), mul(W, m[2]))))
  const dirWorld = (m: V3): V3 => add(mul(F, m[0]), add(mul(U, m[1]), mul(W, m[2])))
  const screen = (p: V3): [number, number] => [cam.cx + (cam.f * p[0]) / p[2], cam.yh - (cam.f * p[1]) / p[2]]

  const nozzle = toWorld([-7.2, 0, 0])
  const unit = cam.f / nozzle[2]
  const flameBehind = F[2] <= 0 // jet coming towards us: the flame points away, hidden behind the body

  const flame = () => {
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
        const g = ctx.createLinearGradient(A[0], A[1], bx, by)
        g.addColorStop(0, c0)
        g.addColorStop(1, c1)
        ctx.fillStyle = g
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

  if (flameBehind) flame()

  type Face = { depth: number; pts: [number, number][]; fill: string }
  const faces: Face[] = []
  for (const t of MODEL) {
    const a = toWorld(t.a), b = toWorld(t.b), c = toWorld(t.c)
    if (a[2] <= 1 || b[2] <= 1 || c[2] <= 1) continue
    const cen = mul(add(add(a, b), c), 1 / 3)
    const n = dirWorld(t.n)
    if (dot(n, mul(cen, -1)) <= 0) continue // faces away from the viewer
    let r: number, g: number, bl: number
    if (t.emit) {
      ;[r, g, bl] = t.col
    } else {
      const lit = 0.46 + 0.62 * Math.max(0, dot(n, LIGHT))
      const rim = Math.max(0, dot(n, mul(F, -1))) * 0.5 // faces that look back catch the afterburner
      r = t.col[0] * lit * 0.92 + 40 * rim
      g = t.col[1] * lit * 0.96 + 90 * rim
      bl = t.col[2] * lit * 1.08 + 190 * rim
    }
    faces.push({
      depth: cen[2],
      pts: [screen(a), screen(b), screen(c)],
      fill: `rgb(${clamp(r, 0, 255) | 0},${clamp(g, 0, 255) | 0},${clamp(bl, 0, 255) | 0})`,
    })
  }
  faces.sort((p, q) => q.depth - p.depth)
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.lineJoin = "round"
  ctx.lineWidth = 0.6
  for (const f of faces) {
    ctx.fillStyle = f.fill
    ctx.strokeStyle = f.fill
    ctx.beginPath()
    ctx.moveTo(f.pts[0][0], f.pts[0][1])
    ctx.lineTo(f.pts[1][0], f.pts[1][1])
    ctx.lineTo(f.pts[2][0], f.pts[2][1])
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
  }
  ctx.restore()

  if (!flameBehind) flame()
}

// A four-pointed twinkle where the jet vanished. k runs from 0 to 1.
function drawTwinkle(ctx: CanvasRenderingContext2D, x: number, y: number, k: number) {
  const grow = k < 0.28 ? k / 0.28 : 1 - (k - 0.28) / 0.72
  const R = 15 * 1.25 * Math.max(0, grow)
  if (R <= 0.2) return
  ctx.save()
  ctx.translate(x, y)
  ctx.globalCompositeOperation = "lighter"
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, R)
  g.addColorStop(0, "rgba(200,225,255,0.7)")
  g.addColorStop(1, "rgba(80,120,255,0)")
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(0, 0, R, 0, Math.PI * 2)
  ctx.fill()
  ctx.rotate(k * (Math.PI / 4) + 0.35)
  ctx.fillStyle = "#fff"
  ctx.beginPath()
  ctx.moveTo(0, -R)
  ctx.quadraticCurveTo(R * 0.08, -R * 0.08, R, 0)
  ctx.quadraticCurveTo(R * 0.08, R * 0.08, 0, R)
  ctx.quadraticCurveTo(-R * 0.08, R * 0.08, -R, 0)
  ctx.quadraticCurveTo(-R * 0.08, -R * 0.08, 0, -R)
  ctx.fill()
  ctx.restore()
}

// ---------------------------------------------------------------- running a flight
const TWINKLE_SECONDS = 1.15
let flying = false

function fly(forced?: Kind): boolean {
  if (flying || !document.body) return false
  const ctx2d = (() => {
    try {
      return document.createElement("canvas").getContext("2d")
    } catch {
      return null
    }
  })()
  if (!ctx2d) return false
  buildModel()

  const w = window.innerWidth
  const h = window.innerHeight
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const cam: Cam = { w, h, f: clamp(0.78 * w, 700, 1100), cx: w / 2, yh: h * 0.85 - 80 }
  const roll = Math.random()
  const kind: Kind = forced ?? (roll < 0.4 ? "uturn" : roll < 0.8 ? "sweep" : "weave")
  const path = planPath(kind, cam)

  const canvas = document.createElement("canvas")
  canvas.setAttribute("aria-hidden", "true")
  canvas.width = Math.round(w * dpr)
  canvas.height = Math.round(h * dpr)
  canvas.style.cssText = `position:fixed;left:0;top:0;width:${w}px;height:${h}px;z-index:-1;pointer-events:none`
  const ctx = canvas.getContext("2d")!
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  // z-index -1: in front of the stars, mountains and mast (all lower), but still behind the page text
  document.body.appendChild(canvas)

  const total = path.seconds + (path.spark ? TWINKLE_SECONDS : 0)
  const endPose = pose(path, 1)
  const endAt: [number, number] = [cam.cx + (cam.f * endPose.P[0]) / endPose.P[2], cam.yh - (cam.f * endPose.P[1]) / endPose.P[2]]
  let elapsed = 0
  let last = 0
  flying = true

  const frame = (now: number) => {
    elapsed += last ? Math.min((now - last) / 1000, 0.1) : 0
    last = now
    ctx.clearRect(0, 0, w, h)
    if (elapsed < path.seconds) {
      const { P, F, bank } = pose(path, elapsed / path.seconds)
      // fades in while still a tiny dot in the distance, and out again at the end
      drawJet(ctx, cam, P, F, bank, elapsed, clamp(Math.min(elapsed / 1, (path.seconds - elapsed) / 0.9)))
    } else if (path.spark) {
      drawTwinkle(ctx, endAt[0], endAt[1], (elapsed - path.seconds) / TWINKLE_SECONDS)
    }
    if (elapsed < total && canvas.isConnected) requestAnimationFrame(frame)
    else {
      canvas.remove()
      flying = false
    }
  }
  requestAnimationFrame(frame)
  return true
}

const darkMode = () => document.documentElement.getAttribute("saved-theme") === "dark"
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

function schedule(seconds: number) {
  window.setTimeout(() => {
    if (document.hidden || reducedMotion() || !darkMode() || !fly()) return schedule(8)
    schedule(rand(32, 80)) // about one jet a minute, at uneven intervals
  }, seconds * 1000)
}

const w = window as unknown as { quartzJetFly?: (kind?: Kind) => void; __quartzJetStarted?: boolean }
if (!w.__quartzJetStarted) {
  w.__quartzJetStarted = true
  w.quartzJetFly = (kind) => void fly(kind)
  schedule(rand(7, 16))
}
