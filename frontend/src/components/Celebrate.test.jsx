// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Confetti, CountUp, Burst, XpBar, LevelUp, StreakDots, makeParticles, stepParticle, reducedMotion } from './Celebrate.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let host, root
const motion = reduce => { window.matchMedia = q => ({ matches: reduce && /reduced-motion/.test(q), media: q, addEventListener() {}, removeEventListener() {} }) }
beforeEach(() => {
  vi.useFakeTimers()
  motion(false)
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  document.body.innerHTML = ''
  vi.useRealTimers()
})
const render = el => act(() => root.render(el))
const advance = ms => act(() => { vi.advanceTimersByTime(ms) })

describe('reducedMotion', () => {
  it('follows the media query and survives a browser without matchMedia', () => {
    expect(reducedMotion()).toBe(false)
    motion(true); expect(reducedMotion()).toBe(true)
    window.matchMedia = undefined; expect(reducedMotion()).toBe(false)
  })
})

describe('CountUp', () => {
  it('runs from the start value to the end value', () => {
    render(<CountUp from={0} to={250} ms={1000} />)
    expect(host.textContent).toBe('0')
    advance(400)
    const mid = Number(host.textContent)
    expect(mid).toBeGreaterThan(0); expect(mid).toBeLessThan(250)
    advance(1000)
    expect(host.textContent).toBe('250')
  })
  it('waits for its delay and formats what it shows', () => {
    render(<CountUp from={3} to={4} ms={200} delay={500} format={n => `${n} weeks`} />)
    advance(300); expect(host.textContent).toBe('3 weeks')
    advance(600); expect(host.textContent).toBe('4 weeks')
  })
  it('shows the final value at once with motion off', () => {
    motion(true)
    render(<CountUp from={0} to={250} />)
    expect(host.textContent).toBe('250')
  })
})

describe('Confetti', () => {
  it('draws on a click-through full-screen canvas outside the app root, and removes it', () => {
    const ctx = { setTransform: vi.fn(), clearRect: vi.fn(), save: vi.fn(), restore: vi.fn(), translate: vi.fn(), rotate: vi.fn(), scale: vi.fn(), fillRect: vi.fn(), beginPath: vi.fn(), arc: vi.fn(), fill: vi.fn() }
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx)
    render(<Confetti count={40} />)
    const canvas = document.body.querySelector('canvas.confetti')
    expect(canvas).toBeTruthy()
    expect(host.contains(canvas)).toBe(false)
    expect(canvas.getAttribute('aria-hidden')).toBe('true')
    advance(100)
    expect(ctx.fillRect.mock.calls.length + ctx.arc.mock.calls.length).toBeGreaterThanOrEqual(40)
    // The burst ends by itself: past its lifetime nothing more is drawn.
    advance(4000)
    const drawn = ctx.fillRect.mock.calls.length
    advance(1000)
    expect(ctx.fillRect.mock.calls.length).toBe(drawn)
    render(null)
    expect(document.body.querySelector('canvas.confetti')).toBeNull()
    getContext.mockRestore()
  })
  it('renders nothing with motion off, or when not fired', () => {
    render(<Confetti fire={0} />)
    expect(document.body.querySelector('canvas')).toBeNull()
    motion(true)
    render(<Confetti />)
    expect(document.body.querySelector('canvas')).toBeNull()
  })
  it('does not throw where a canvas has no 2d context', () => {
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    expect(() => { render(<Confetti />); advance(200) }).not.toThrow()
    getContext.mockRestore()
  })
  it('throws its pieces up from the origin and lets them fall', () => {
    let seed = 1
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
    const parts = makeParticles(60, 400, 800, { x: 0.5, y: 0.4 }, rnd)
    expect(parts).toHaveLength(60)
    expect(parts.every(p => p.x === 200 && p.y === 320)).toBe(true)
    expect(parts.filter(p => p.vy < 0).length).toBeGreaterThan(30)        // mostly upwards
    for (let i = 0; i < 400; i++) parts.forEach(p => stepParticle(p, 800))
    expect(parts.every(p => p.vy > 0)).toBe(true)                         // gravity wins
    expect(parts.every(p => p.y > 800)).toBe(true)                        // and they leave the screen
  })
})

describe('XpBar', () => {
  const width = () => host.querySelector('.xpbar-fill').style.width
  it('fills from where the level stood to where it stands', () => {
    render(<XpBar from={0.2} to={0.65} delay={100} />)
    expect(width()).toBe('20%')
    advance(150)
    expect(width()).toBe('65%')
    expect(host.querySelector('[role=progressbar]').getAttribute('aria-valuenow')).toBe('65')
  })
  it('on a level-up runs to the end, then starts the new level from empty', () => {
    render(<XpBar from={0.8} to={0.1} levelUp delay={100} />)
    advance(150); expect(width()).toBe('100%')
    advance(720); expect(width()).toBe('0%')
    expect(host.querySelector('.xpbar-fill').classList.contains('snap')).toBe(true)
    advance(100); expect(width()).toBe('10%')
    expect(host.querySelector('.xpbar-fill').classList.contains('snap')).toBe(false)
  })
  it('sits at its final value with motion off', () => {
    motion(true)
    render(<XpBar from={0.8} to={0.1} levelUp />)
    expect(width()).toBe('10%')
  })
})

describe('LevelUp', () => {
  it('covers the screen with the new level and tier, and closes on the button or Enter', () => {
    const onClose = vi.fn()
    render(<LevelUp level={5} tier="Regular" onClose={onClose} />)
    const el = document.body.querySelector('.levelup')
    expect(el.getAttribute('role')).toBe('dialog')
    expect(el.querySelector('.levelup-num').textContent).toBe('5')
    expect(el.textContent).toContain('Level up!')
    expect(el.textContent).toContain('Level 5 · Regular')
    expect(el.querySelector('.burst-rays')).toBeTruthy()
    act(() => el.querySelector('button').click())
    act(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })))
    expect(onClose).toHaveBeenCalledTimes(2)
  })
  it('still shows everything with motion off, without confetti', () => {
    motion(true)
    render(<LevelUp level={12} tier="Athlete" onClose={() => {}} />)
    expect(document.body.querySelector('.levelup-num').textContent).toBe('12')
    expect(document.body.querySelector('canvas')).toBeNull()
  })
})

describe('Burst and StreakDots', () => {
  it('wraps its child in rays', () => {
    render(<Burst rays={8}><b>hi</b></Burst>)
    expect(host.querySelectorAll('.burst-rays line')).toHaveLength(8)
    expect(host.querySelector('.burst-in').textContent).toBe('hi')
  })
  it('draws one dot per day with its state, today marked', () => {
    const dots = [
      { iso: '2026-06-29', state: 'trained', today: false, past: true },
      { iso: '2026-06-30', state: 'planned', today: false, past: true },
      { iso: '2026-07-01', state: 'planned', today: true, past: false },
      { iso: '2026-07-02', state: 'rest', today: false, past: false },
    ]
    render(<StreakDots dots={dots} labels={['Mo', 'Tu', 'We', 'Th']} />)
    const els = [...host.querySelectorAll('.sdot')]
    expect(els.map(e => e.className)).toEqual(['sdot trained past', 'sdot planned past', 'sdot planned today', 'sdot rest'])
    expect(els.map(e => e.textContent)).toEqual(['Mo', 'Tu', 'We', 'Th'])
    expect(els.map(e => e.title)).toEqual(['Trained', 'Planned', 'Planned', 'Rest day'])
    expect(els[0].querySelector('svg')).toBeTruthy()
    expect(els[1].querySelector('svg')).toBeNull()
  })
})
