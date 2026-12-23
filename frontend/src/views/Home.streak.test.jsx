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
const chip = () => host.querySelector('.streak-chip')

describe('Home — the streak', () => {
  it('is one number on the poster, and the week is segments under it', () => {
    // Two a week planned; the last three weeks had two each, this week has one so far.
    const ws = mondays(4).flatMap((d, i) => (i < 3 ? [workout(d), { ...workout(d), id: 'x' + d }] : [workout(d)]))
    setS({ workouts: ws }); mount()
    expect(chip().textContent).toBe('3')
    expect(chip().getAttribute('aria-label')).toBe('3 week streak')
    // No week row, no level, no freezes, no counts: those are in the calendar and in Stats.
    expect(host.querySelector('.wday')).toBeNull()
    expect(host.textContent).not.toContain('Level')
    // The week is three quiet segments under the poster: one done, the next one up, one to go.
    expect([...host.querySelectorAll('.week-seg i')].map(e => e.className)).toEqual(['d', 'n'])
    expect(host.querySelector('.week-count').textContent).toBe('1 / 2 this week')
  })

  it('opens the calendar when tapped', async () => {
    const { calendarSheet } = await import('../sheets.jsx')
    setS({ workouts: mondays(2).map(workout), week: { 1: ['r1'] } }); mount()
    act(() => chip().click())
    expect(calendarSheet).toHaveBeenCalled()
  })

  it('reads zero on an empty history', () => {
    setS(); mount()
    expect(chip().textContent).toBe('0')
  })

  it('is the plain count of weeks trained with the motivation features off', () => {
    // One a week against a plan of two: no weekly-goal streak, but three weeks trained in a row.
    setS({ gamify: false, workouts: mondays(3).map(workout) }); mount()
    expect(chip().textContent).toBe('3')
    setS({ gamify: true, workouts: mondays(3).map(workout) }); act(() => root.render(<Home />))
    expect(chip().textContent).toBe('0')
  })
})
