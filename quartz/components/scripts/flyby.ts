// Shared engine for the small aircraft that fly across the background of the site: a low-poly 3D
// renderer, a flight planner and a scheduler. jet.inline.ts (dark mode) and heli.inline.ts (light mode)
// each describe one aircraft and hand it to `register`.
//
// Everything is drawn on a transparent canvas behind the page: flat-shaded triangles, rotated in 3D
// (heading, bank and pitch follow the flight path) and projected with perspective. Every flight is
// planned from fresh random numbers and is checked against the window edges, so the whole flight is
// always visible: the aircraft appears as a tiny dot in the distance, comes closer, turns across the
// screen and leaves into the distance again.

export type V3 = [number, number, number]
export type RGB = [number, number, number]
export type Kind = "uturn" | "sweep" | "weave" | "hover"
export type Cam = { w: number; h: number; f: number; cx: number; yh: number }
export type Path = { seconds: number; pos: V3[]; fwd: V3[]; bank: number[]; pitch: number[]; spark: boolean }
export type Tri = { a: V3; b: V3; c: V3; n: V3; col: RGB; emit: boolean; bias: number }

// What the engine hands to an aircraft's own drawing code (flame, rotors, lights)
export type Geo = {
  cam: Cam
  P: V3
  F: V3
  time: number
  alpha: number
  unit: number // pixels per metre at the aircraft's distance
  toWorld: (m: V3) => V3
  dirWorld: (m: V3) => V3
  screen: (p: V3) => [number, number]
}

export interface Aircraft {
  command: string // helper to call from the browser console
  theme: "dark" | "light" // the theme it flies in
  length: number // metres
  extent: number // metres: half the width it needs, to keep it inside the window
  nearPx: [number, number] // size near the viewer, as a fraction of the window width
  tempo: number // 1 = same speed as the jet; larger is slower
  kinds: [Kind, number][] // flight types and how often each is chosen
  spark: number // chance of ending with a twinkle (otherwise it fades away)
  heading: "velocity" | "held" // nose follows the flight direction, or turns lazily
  bankGain: number
  bankMax: number
  pitchDown: number // radians of nose-down at full speed
  bobMetres: number // gentle hovering up and down
  gapSeconds: [number, number] // time between flights
  build: (b: Builder) => void
  shade: (n: V3, base: RGB, F: V3) => RGB
  extras: (ctx: CanvasRenderingContext2D, g: Geo, phase: "before" | "after") => void
}

// ---------------------------------------------------------------- small maths helpers
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k]
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2])
export const norm = (a: V3): V3 => mul(a, 1 / (len(a) || 1))
export const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
export const rand = (a: number, b: number) => a + Math.random() * (b - a)
export const chance = (p: number) => Math.random() < p
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const rgb = (c: RGB) => `rgb(${clamp(c[0], 0, 255) | 0},${clamp(c[1], 0, 255) | 0},${clamp(c[2], 0, 255) | 0})`

// ---------------------------------------------------------------- building a model from triangles
export type Builder = {
  tris: Tri[]
  tri: (a: V3, b: V3, c: V3, col: RGB, inside: V3, emit?: boolean, bias?: number) => void
  quad: (a: V3, b: V3, c: V3, d: V3, col: RGB, inside: V3, bias?: number) => void
  box: (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, col: RGB, front?: RGB) => void
}

// `inside` is any point inside the part; it makes every normal point outwards. A negative `bias` draws a
// flat detail (a window, a marking) on top of the surface it sits on.
export function newBuilder(): Builder {
  const tris: Tri[] = []
  const tri: Builder["tri"] = (a, b, c, col, inside, emit = false, bias = 0) => {
    const cr = cross(sub(b, a), sub(c, a))
    if (len(cr) < 1e-6) return
    let n = norm(cr)
    if (dot(n, sub(mul(add(add(a, b), c), 1 / 3), inside)) < 0) n = mul(n, -1)
    tris.push({ a, b, c, n, col, emit, bias })
  }
  const quad: Builder["quad"] = (a, b, c, d, col, inside, bias = 0) => {
    tri(a, b, c, col, inside, false, bias)
    tri(a, c, d, col, inside, false, bias)
  }
  const box: Builder["box"] = (x0, x1, y0, y1, z0, z1, col, front = col) => {
    const p = (x: number, y: number, z: number): V3 => [x, y, z]
    const c: V3 = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2]
    quad(p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), p(x1, y0, z1), front, c)
    quad(p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0), col, c)
    quad(p(x0, y1, z0), p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0), col, c)
    quad(p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1), col, c)
    quad(p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0), p(x1, y0, z0), col, c)
    quad(p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1), col, c)
  }
  return { tris, tri, quad, box }
}

// ---------------------------------------------------------------- flight planning
const N = 300 // samples along a flight
const EDGE = 8 // px kept free at the window edges

function wrapAngle(a: number) {
  while (a > Math.PI) a -= 2 * Math.PI
  while (a < -Math.PI) a += 2 * Math.PI
  return a
}

function finishPath(ac: Aircraft, pos: V3[], seconds: number, spark: boolean): Path {
  const dt = seconds / (N - 1)
  const vel = pos.map((_, i) => mul(sub(pos[Math.min(N - 1, i + 1)], pos[Math.max(0, i - 1)]), 1 / (2 * dt)))
  let fwd: V3[]
  const psi: number[] = []
  if (ac.heading === "velocity") {
    fwd = vel.map(norm)
    fwd.forEach((f, i) => {
      const a = Math.atan2(f[2], f[0])
      psi.push(i > 0 ? psi[i - 1] + wrapAngle(a - psi[i - 1]) : a)
    })
  } else {
    // the nose turns lazily towards the direction of travel, and keeps its heading while hovering
    let a = Math.atan2(vel[0][2], vel[0][0])
    vel.forEach((v, i) => {
      const target = Math.atan2(v[2], v[0])
      const angular = Math.hypot(v[0], v[2]) / pos[i][2] // fraction of its distance covered per second
      const gate = clamp(angular / 0.03)
      a += wrapAngle(target - a) * (1 - Math.exp((-dt * gate) / 0.7))
      psi.push(a)
    })
    fwd = psi.map((a): V3 => [Math.cos(a), 0, Math.sin(a)])
  }
  // bank into the turn: proportional to how fast the heading changes
  let bank = psi.map((_, i) => {
    const rate = (psi[Math.min(N - 1, i + 1)] - psi[Math.max(0, i - 1)]) / (2 * dt)
    return clamp(rate * ac.bankGain, -ac.bankMax, ac.bankMax)
  })
  for (let k = 0; k < 8; k++) bank = bank.map((_, i) => (bank[Math.max(0, i - 1)] + bank[i] * 2 + bank[Math.min(N - 1, i + 1)]) / 4)
  // nose down while moving fast
  let pitch = vel.map((v, i) => -ac.pitchDown * clamp(Math.hypot(v[0], v[2]) / pos[i][2] / 0.2))
  for (let k = 0; k < 8; k++) pitch = pitch.map((_, i) => (pitch[Math.max(0, i - 1)] + pitch[i] * 2 + pitch[Math.min(N - 1, i + 1)]) / 4)
  return { seconds, pos, fwd, bank, pitch, spark }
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

function tryPath(ac: Aircraft, kind: Kind, cam: Cam, safe: boolean): Path {
  const { w, h, f, cx, yh } = cam
  const r = (a: number, b: number) => (safe ? (a + b) / 2 : rand(a, b))
  const d = !safe && chance(0.5) ? -1 : 1 // which way it sweeps across: 1 = left to right
  const nearPx = clamp(w * r(ac.nearPx[0], ac.nearPx[1]), 40, 108)
  const zN = (ac.length * f) / nearPx
  const zStart = (ac.length * f) / r(5, 8)
  const zEnd = (ac.length * f) / r(4.5, 7.5)
  const yMax = h * 0.878 - 16 // keep it above the bottom of the page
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
  } else if (kind === "hover") {
    span = w * r(0.03, 0.07)
    centre = w * r(0.3, 0.7)
    T2 = r(3.5, 5.5)
    depths = [zN, zN * r(0.97, 1.06)]
  } else {
    span = w * r(0.4, 0.55)
    centre = w * r(0.4, 0.6)
    T2 = r(3.5, 5)
    depths = [zN, zN * r(1.3, 1.8), zN * r(0.85, 1.25)]
  }
  const n = depths.length
  const us = depths.map((_, i) => centre + d * span * (i / (n - 1) - 0.5) + (i > 0 && i < n - 1 ? rand(-0.05, 0.05) * w : 0))
  const uNear = us.map((u) => clamp(u, 0.14 * w, 0.86 * w))
  const yNears = depths.map(() => Math.min(yNear + r(-12, 12), yMax - 14))

  const k = ac.tempo
  const T1 = r(3.3, 4.6) * k
  const T3 = r(3, 4.2) * k
  T2 *= k
  const ts = [0, ...uNear.map((_, i) => T1 + (T2 * i) / (n - 1)), T1 + T2 + T3]
  const uAll = [clamp(uNear[0] - d * r(0, 0.1) * w, 0.12 * w, 0.88 * w), ...uNear, clamp(uNear[n - 1] + d * r(-0.08, 0.14) * w, 0.12 * w, 0.88 * w)]
  const yAll = [yh + r(2, 12), ...yNears, yh - r(0, 45)]
  const lAll = [zStart, ...depths, zEnd].map(Math.log)
  const total = ts[ts.length - 1]

  const mu = smoothSlopes(ts, uAll)
  const my = smoothSlopes(ts, yAll)
  const ml = lAll.map(() => 0) // depth changes are slow in and slow out
  const phase = rand(0, 6.28)
  const pos: V3[] = []
  for (let i = 0; i < N; i++) {
    const t = (total * i) / (N - 1)
    const z = Math.exp(hermite(ts, lAll, ml, t))
    const u = hermite(ts, uAll, mu, t)
    const yS = hermite(ts, yAll, my, t)
    const bob = ac.bobMetres * Math.sin(phase + (6.283 * t) / 2.7)
    pos.push([((u - cx) * z) / f, ((yh - yS) * z) / f + bob, z])
  }
  return finishPath(ac, pos, total, safe ? ac.spark > 0 : chance(ac.spark))
}

// Every point of the flight must be inside the window, with the whole aircraft in view
function fits(ac: Aircraft, path: Path, cam: Cam) {
  const yMax = cam.h * 0.878 - 16
  return path.pos.every((p) => {
    const z = p[2]
    const u = cam.cx + (cam.f * p[0]) / z
    const yS = cam.yh - (cam.f * p[1]) / z
    const ext = (ac.extent * cam.f) / z
    return z > 40 && u - ext >= EDGE && u + ext <= cam.w - EDGE && yS <= yMax && yS >= 0
  })
}

export function planPath(ac: Aircraft, kind: Kind, cam: Cam): Path {
  for (let i = 0; i < 60; i++) {
    const path = tryPath(ac, kind, cam, false)
    if (fits(ac, path, cam)) return path
  }
  return tryPath(ac, "uturn", cam, true) // a plain, safe turn in the middle of the screen
}

export function pickKind(ac: Aircraft): Kind {
  let roll = Math.random() * ac.kinds.reduce((s, k) => s + k[1], 0)
  for (const [kind, weight] of ac.kinds) {
    roll -= weight
    if (roll <= 0) return kind
  }
  return ac.kinds[0][0]
}

// ---------------------------------------------------------------- drawing
export function pose(path: Path, p: number) {
  const x = clamp(p) * (N - 1)
  const i = Math.min(N - 2, Math.floor(x))
  const t = x - i
  const mix = (a: number[]) => a[i] + (a[i + 1] - a[i]) * t
  return {
    P: lerp3(path.pos[i], path.pos[i + 1], t),
    F: norm(lerp3(path.fwd[i], path.fwd[i + 1], t)),
    bank: mix(path.bank),
    pitch: mix(path.pitch),
  }
}

export function drawAircraft(
  ctx: CanvasRenderingContext2D,
  cam: Cam,
  ac: Pick<Aircraft, "shade" | "extras">, // airship.inline.ts draws with this too
  model: Tri[],
  P: V3,
  F0: V3,
  bank: number,
  pitch: number,
  time: number,
  alpha: number
) {
  const W0 = norm(cross(F0, [0, 1, 0]))
  const U0 = cross(W0, F0)
  const cb = Math.cos(bank)
  const sb = Math.sin(bank)
  const W = add(mul(W0, cb), mul(U0, sb))
  const Ub = sub(mul(U0, cb), mul(W0, sb))
  const cp = Math.cos(pitch)
  const sp = Math.sin(pitch)
  const F = add(mul(F0, cp), mul(Ub, sp))
  const U = sub(mul(Ub, cp), mul(F0, sp))
  const toWorld = (m: V3): V3 => add(P, add(mul(F, m[0]), add(mul(U, m[1]), mul(W, m[2]))))
  const dirWorld = (m: V3): V3 => add(mul(F, m[0]), add(mul(U, m[1]), mul(W, m[2])))
  const screen = (p: V3): [number, number] => [cam.cx + (cam.f * p[0]) / p[2], cam.yh - (cam.f * p[1]) / p[2]]
  const geo: Geo = { cam, P, F, time, alpha, unit: cam.f / P[2], toWorld, dirWorld, screen }

  ac.extras(ctx, geo, "before")

  type Face = { depth: number; pts: [number, number][]; fill: string }
  const faces: Face[] = []
  for (const t of model) {
    const a = toWorld(t.a)
    const b = toWorld(t.b)
    const c = toWorld(t.c)
    if (a[2] <= 1 || b[2] <= 1 || c[2] <= 1) continue
    const cen = mul(add(add(a, b), c), 1 / 3)
    const n = dirWorld(t.n)
    if (dot(n, mul(cen, -1)) <= 0) continue // faces away from the viewer
    faces.push({ depth: cen[2] + t.bias, pts: [screen(a), screen(b), screen(c)], fill: rgb(t.emit ? t.col : ac.shade(n, t.col, F)) })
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

  ac.extras(ctx, geo, "after")
}

// A four-pointed twinkle where an aircraft vanished. k runs from 0 to 1.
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
let flying = false // one aircraft at a time, whichever kind

const themeNow = () => document.documentElement.getAttribute("saved-theme")

function fly(ac: Aircraft, model: Tri[], forced?: Kind): boolean {
  if (flying || !document.body || themeNow() !== ac.theme) return false
  try {
    if (!document.createElement("canvas").getContext("2d")) return false
  } catch {
    return false
  }

  const w = window.innerWidth
  const h = window.innerHeight
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const cam: Cam = { w, h, f: clamp(0.78 * w, 700, 1100), cx: w / 2, yh: h * 0.85 - 80 }
  const path = planPath(ac, forced ?? pickKind(ac), cam)

  const canvas = document.createElement("canvas")
  canvas.setAttribute("aria-hidden", "true")
  canvas.width = Math.round(w * dpr)
  canvas.height = Math.round(h * dpr)
  // z-index -1: in front of the sky, mountains and mast (all lower), but still behind the page text
  canvas.style.cssText = `position:fixed;left:0;top:0;width:${w}px;height:${h}px;z-index:-1;pointer-events:none`
  const ctx = canvas.getContext("2d")!
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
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
      const { P, F, bank, pitch } = pose(path, elapsed / path.seconds)
      // fades in while still a tiny dot in the distance, and out again at the end
      const alpha = clamp(Math.min(elapsed / 1, (path.seconds - elapsed) / 0.9))
      drawAircraft(ctx, cam, ac, model, P, F, bank, pitch, elapsed, alpha)
    } else if (path.spark) {
      drawTwinkle(ctx, endAt[0], endAt[1], (elapsed - path.seconds) / TWINKLE_SECONDS)
    }
    // the aircraft belongs to one theme: if the theme is switched mid-flight it vanishes at once
    if (elapsed < total && canvas.isConnected && themeNow() === ac.theme) requestAnimationFrame(frame)
    else {
      canvas.remove()
      flying = false
    }
  }
  requestAnimationFrame(frame)
  return true
}

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

// Starts an aircraft: it flies now and then, only in its own theme, and only while the page is visible
export function register(ac: Aircraft) {
  const w = window as unknown as Record<string, unknown>
  const flag = `__${ac.command}Started`
  if (w[flag]) return
  w[flag] = true
  let model: Tri[] | null = null
  const run = (kind?: Kind) => {
    if (!model) {
      const b = newBuilder()
      ac.build(b)
      model = b.tris
    }
    return fly(ac, model, kind)
  }
  w[ac.command] = (kind?: Kind) => void run(kind)

  const schedule = (seconds: number) => {
    window.setTimeout(() => {
      if (document.hidden || reducedMotion() || themeNow() !== ac.theme || !run()) return schedule(8)
      schedule(rand(ac.gapSeconds[0], ac.gapSeconds[1])) // at uneven intervals
    }, seconds * 1000)
  }
  schedule(rand(7, 16))
}
