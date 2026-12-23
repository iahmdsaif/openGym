import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Icon from './Icon.jsx'
import { Button } from './ui.jsx'
import { t } from '../lib/i18n.js'

// The celebration kit of the motivation features (lib/gamify.js): confetti, a burst of rays, a
// number that counts up, an XP bar that fills and the full-screen level-up moment. Hand-written
// on purpose — CSS keyframes, one SVG and one small canvas, no library.
//
// Motion is optional everywhere. index.css switches every animation and transition off under
// prefers-reduced-motion, so each piece is built to read correctly at rest: the base style IS
// the final state, numbers start at their final value and the confetti is not drawn at all.

export const reducedMotion = () => {
  try { return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch (e) { return false }
}

const easeOut = p => 1 - Math.pow(1 - p, 3)

// A number that runs from `from` to `to`. With motion off (or nothing to count) it is simply `to`.
export function CountUp({ to, from = 0, ms = 900, delay = 0, format = n => String(n) }) {
  const still = reducedMotion() || from === to
  const [n, setN] = useState(still ? to : from)
  useEffect(() => {
    if (still) { setN(to); return }
    let raf = 0
    const t0 = Date.now() + delay
    const tick = () => {
      const p = Math.min(1, Math.max(0, (Date.now() - t0) / ms))
      setN(Math.round(from + (to - from) * easeOut(p)))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [to, from, ms, delay, still])
  return <span className="countup">{format(n)}</span>
}

// ---------------------------------------------------------------- confetti --
const COLORS = ['#ff453a', '#ff9f0a', '#ffd60a', '#30d158', '#40c8e0', '#0a84ff', '#bf5af2', '#ff375f']

// One piece of paper: thrown from the origin, slowed by drag, pulled down by gravity, spinning
// and fluttering on the way. Pure, so the motion can be tested without a canvas.
export function makeParticles(count, w, h, { x = 0.5, y = 0.35 } = {}, rnd = Math.random) {
  return Array.from({ length: count }, (_, i) => {
    const angle = -Math.PI / 2 + (rnd() - 0.5) * Math.PI * 1.5
    const speed = (0.012 + rnd() * 0.02) * Math.max(w, h)
    return {
      x: w * x, y: h * y,
      vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 0.004 * h,
      size: 6 + rnd() * 7, color: COLORS[i % COLORS.length],
      rot: rnd() * Math.PI * 2, spin: (rnd() - 0.5) * 0.5,
      flutter: rnd() * Math.PI * 2, round: rnd() < 0.25,
    }
  })
}
export function stepParticle(p, h) {
  p.vx *= 0.985
  p.vy = p.vy * 0.985 + 0.00055 * h
  p.x += p.vx + Math.sin(p.flutter) * 0.6
  p.y += p.vy
  p.rot += p.spin
  p.flutter += 0.12
  return p
}

const CONFETTI_MS = 3200

/**
 * A burst of confetti over the whole screen. `fire` is a counter: every new truthy value throws
 * another burst. Draws nothing with motion off. Never takes a tap — the canvas is click-through.
 */
export function Confetti({ fire = 1, count = 140, origin }) {
  const ref = useRef(null)
  const still = reducedMotion()
  useEffect(() => {
    const canvas = ref.current
    if (!fire || still || !canvas) return
    const ctx = canvas.getContext && canvas.getContext('2d')
    if (!ctx) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const w = window.innerWidth, h = window.innerHeight
    canvas.width = w * dpr; canvas.height = h * dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const parts = makeParticles(count, w, h, origin)
    const t0 = Date.now()
    let raf = 0
    const frame = () => {
      const age = Date.now() - t0
      ctx.clearRect(0, 0, w, h)
      if (age > CONFETTI_MS) return
      ctx.globalAlpha = Math.min(1, (CONFETTI_MS - age) / 600)
      for (const p of parts) {
        stepParticle(p, h)
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rot)
        ctx.scale(1, Math.cos(p.flutter))          // the flip of a falling piece of paper
        ctx.fillStyle = p.color
        if (p.round) { ctx.beginPath(); ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2); ctx.fill() }
        else ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2)
        ctx.restore()
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => { cancelAnimationFrame(raf); ctx.clearRect(0, 0, w, h) }
  }, [fire, still, count, origin?.x, origin?.y])
  if (!fire || still) return null
  return createPortal(<canvas ref={ref} className="confetti" aria-hidden="true" />, document.body)
}

// ------------------------------------------------------------------- burst --
// Rays that pop out from behind whatever it wraps (a flame, a level badge).
export function Burst({ children, rays = 12, className = '' }) {
  return <span className={'burst ' + className}>
    <svg className="burst-rays" viewBox="-50 -50 100 100" aria-hidden="true">
      {Array.from({ length: rays }, (_, i) => (
        <line key={i} x1="0" y1="-30" x2="0" y2="-46" transform={`rotate(${(360 / rays) * i})`} />
      ))}
    </svg>
    <span className="burst-in">{children}</span>
  </span>
}

// ------------------------------------------------------------------ XP bar --
/**
 * The bar towards the next level, filling from `from` to `to` (both 0–1). With `levelUp` it runs
 * to the end first, then starts again from empty towards `to` — the bar of the new level.
 */
export function XpBar({ from = 0, to = 0, levelUp = false, delay = 250 }) {
  const still = reducedMotion()
  const [pct, setPct] = useState(still ? to : from)
  const [snap, setSnap] = useState(false)       // true while jumping back to empty, untransitioned
  useEffect(() => {
    if (still) { setPct(to); return }
    const timers = []
    const at = (ms, fn) => timers.push(setTimeout(fn, ms))
    if (levelUp) {
      at(delay, () => setPct(1))
      at(delay + 750, () => { setSnap(true); setPct(0) })
      at(delay + 800, () => { setSnap(false); setPct(to) })
    } else at(delay, () => setPct(to))
    return () => timers.forEach(clearTimeout)
  }, [from, to, levelUp, delay, still])
  const width = Math.round(Math.min(1, Math.max(0, pct)) * 1000) / 10
  return <div className="xpbar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(to * 100)}>
    <div className={'xpbar-fill' + (snap ? ' snap' : '')} style={{ width: width + '%' }} />
  </div>
}

// ---------------------------------------------------------------- level up --
/** The full-screen level-up moment. Covers the app until dismissed. */
export function LevelUp({ level, tier, onClose }) {
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape' || e.key === 'Enter') onClose?.() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return createPortal(
    <div className="levelup" role="dialog" aria-modal="true" aria-label={t('Level up!')}>
      <Confetti count={220} origin={{ x: 0.5, y: 0.4 }} />
      <div className="levelup-in">
        <Burst rays={16} className="burst-lg">
          <span className="levelup-badge"><span className="levelup-num">{level}</span></span>
        </Burst>
        <div className="levelup-ttl">{t('Level up!')}</div>
        <div className="levelup-sub"><Icon name="crown" />{t('Level {0}', level)} · {t(tier)}</div>
        <Button variant="primary" onClick={onClose}>{t('Continue')}</Button>
      </div>
    </div>, document.body)
}

// ------------------------------------------------------------- streak dots --
// The current week as a row of dots (lib/gamify.js weekDots): filled when trained, a ring on a
// planned day, faint on a rest day, and today marked.
export function StreakDots({ dots, labels }) {
  return <div className="sdots">
    {dots.map((d, i) => (
      <div key={d.iso} className={'sdot ' + d.state + (d.today ? ' today' : '') + (d.past ? ' past' : '')}
        title={t(d.state === 'trained' ? 'Trained' : d.state === 'planned' ? 'Planned' : 'Rest day')}>
        <span className="sdot-c">{d.state === 'trained' && <Icon name="check" />}</span>
        <span className="sdot-l">{labels ? labels[i] : ''}</span>
      </div>
    ))}
  </div>
}
