// @vitest-environment happy-dom
// Home's streak card with the motivation features on (lib/gamify.js): the weekly-goal streak,
// freezes held, the week's day dots and the level — and the plain card with them switched off.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { useStore } from '../store/useStore.js'
import { isoOf } from '../lib/format.js'
import Home from './Home.jsx'

vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))
vi.mock('../sheets.jsx', () => ({
  starterPlanSheet: vi.fn(), bwSheet: vi.fn(), goalSheet: vi.fn(), dayOverrideSheet: vi.fn(),
  calendarSheet: vi.fn(), startFlow: vi.fn(), bwDeltaColor: () => '', weighInsSheet: vi.fn(),
}))

const routines = [{ id: 'r1', name: 'Push', emoji: null, ex: [{ id: '0025' }] }]
// Wednesday 16 September 2026; one workout on the Monday of each of the last `n` weeks,
// the current one included.
const NOW = new Date('2026-09-16T12:00:00')
const mondays = n => Array.from({ length: n }, (_, k) => { const d = new Date('2026-09-14T12:00:00'); d.setDate(d.getDate() - 7 * (n - 1 - k)); return isoOf(d) })
const workout = d => ({ id: 'w' + d, d, start: +new Date(d + 'T10:00:00'), end: +new Date(d + 'T11:00:00'), prs: [], entries: [{ id: '0025', sets: [{ w: 50, r: 10, done: true }] }] })

let host, root
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove(); vi.useRealTimers() })

const setS = (over = {}) => useStore.setState(s => ({
  S: { ...s.S, routines, dayPlan: {}, active: null, weighIn: false, weekStart: 1, gamify: true, week: { 1: ['r1'], 3: ['r1'] }, workouts: [], ...over },
  user: null,
}))
const mount = () => act(() => root.render(<Home />))
const card = () => host.querySelector('.streak-top')?.closest('.card')

describe('Home — streak card', () => {
  it('shows the weekly-goal streak, what is left this week, the dots and the level', () => {
    // Two a week planned; the last three weeks had two each, this week has one so far.
    const ws = mondays(4).flatMap((d, i) => (i < 3 ? [workout(d), { ...workout(d), id: 'x' + d }] : [workout(d)]))
    setS({ workouts: ws }); mount()
    const text = card().textContent
    expect(text).toContain('3 week streak')
    expect(text).toContain('1 / 2 this week')
    expect(text).toContain('1 more this week to keep your streak')
    expect(text).toContain('Level 3 · Rookie')
    expect(card().querySelector('.streak-flame').classList.contains('lit')).toBe(true)
    expect(card().querySelector('.streak-freezes')).toBeNull()
    expect([...card().querySelectorAll('.sdot')].map(e => e.className)).toEqual([
      'sdot trained past', 'sdot rest past', 'sdot planned today', 'sdot rest', 'sdot rest', 'sdot rest', 'sdot rest',
    ])
    expect([...card().querySelectorAll('.sdot-l')].map(e => e.textContent)).toEqual(['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'])
  })

  it('shows the freezes held, and starts the row on Sunday when the week does', () => {
    setS({ week: { 1: ['r1'] }, workouts: mondays(9).map(workout), weekStart: 0 }); mount()
    expect(card().textContent).toContain('9 week streak')
    expect(card().querySelector('.streak-freezes').textContent).toBe('2')
    expect(card().querySelector('.streak-freezes').title).toBe('Streak freezes: 2')
    expect(card().textContent).toContain('1 / 1 this week · 9 workouts total')
    expect([...card().querySelectorAll('.sdot-l')].map(e => e.textContent)[0]).toBe('Su')
  })

  it('reads zero with an unlit flame on an empty history', () => {
    setS(); mount()
    expect(card().textContent).toContain('0 week streak')
    expect(card().textContent).toContain('Level 1 · Rookie')
    expect(card().querySelector('.streak-flame').classList.contains('lit')).toBe(false)
  })

  it('is the plain week streak with the setting off', () => {
    setS({ gamify: false, workouts: mondays(3).map(workout) }); mount()
    expect(host.querySelector('.streak-top')).toBeNull()
    expect(host.querySelector('.sdots')).toBeNull()
    expect(host.textContent).toContain('3 week streak')
    expect(host.textContent).not.toContain('Level 1')
  })
})
