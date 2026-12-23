// @vitest-environment happy-dom
// The motivation features on the finish screen (lib/gamify.js): what the workout earned, the
// streak ticking up when it met the weekly goal, confetti on a PR and the level-up moment — and
// none of it with the Settings switch off.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { DEF, useStore } from './store/useStore.js'
import { useUI } from './store/useUI.js'
import { finishWorkout } from './sheets.jsx'

const BENCH = '0025'
const clone = v => JSON.parse(JSON.stringify(v))
const S = () => useStore.getState().S
const mounted = []

function mountTopSheet() {
  const sheet = useUI.getState().sheets.at(-1)
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(sheet.render(() => useUI.getState().closeSheet(sheet.id))))
  return host
}
// A session in progress with `sets` work sets of bench done, started an hour ago.
const active = (sets, w = 50) => ({
  id: 'a' + sets + w, d: '2026-09-16', start: Date.now() - 3600000, name: 'Push', routineIds: ['A'],
  entries: [{ id: BENCH, sets: Array.from({ length: sets }, () => ({ w, r: 10, done: true })) }],
})
function install(extra = {}) {
  const st = clone(DEF)
  Object.assign(st, {
    routines: [{ id: 'A', name: 'Push', emoji: 'dumbbell', ex: [{ id: BENCH, sets: 3, reps: 10, weight: 50, mode: 'reps' }] }],
    week: { 3: ['A'] }, dayPlan: {}, workouts: [], weighIn: false, sound: false, active: active(3),
  }, extra)
  useStore.setState({ S: st, user: null })
}

beforeEach(() => {
  // Wednesday 16 September 2026, midday.
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-09-16T12:00:00'))
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  window.matchMedia = q => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })
  localStorage.clear()
  useUI.setState({ sheets: [], toasts: [] })
  document.body.innerHTML = ''
})
afterEach(() => {
  mounted.splice(0).forEach(root => act(() => root.unmount()))
  vi.useRealTimers()
})

describe('finish screen — motivation features', () => {
  it('shows the XP earned, the level bar and the streak the workout started', () => {
    install()
    act(() => finishWorkout())
    const host = mountTopSheet()
    act(() => { vi.advanceTimersByTime(3000) })
    const reward = host.querySelector('.reward')
    // 100 for the workout, 3 work sets, one PR (the first bench ever logged).
    expect(reward.querySelector('.reward-xp').textContent).toBe('+180 XP')
    expect(reward.textContent).toContain('Level 1 · Rookie')
    expect(reward.textContent).toContain('120 XP to level 2')
    expect(reward.querySelector('.xpbar-fill').style.width).toBe('60%')
    expect(reward.querySelector('.reward-streak').textContent).toContain('1 week streak')
    expect(reward.querySelector('.reward-streak').textContent).toContain('Weekly goal reached!')
    // A PR throws confetti; this one did not reach a new level.
    expect(document.body.querySelector('canvas.confetti')).toBeTruthy()
    expect(document.body.querySelector('.levelup')).toBeNull()
    expect(S().celebrated).toEqual({ level: 1, week: '2026-09-14' })
    // The first workout and the first PR are achievements (lib/achievements.js).
    expect([...reward.querySelectorAll('.reward-badge')].map(e => e.textContent.replace(/\u00a0/g, ' '))).toEqual([
      'New achievement: Workouts · 1', 'New achievement: PRs · 1',
    ])
  })

  it('takes the whole screen for a level-up, once, after the bar has run', () => {
    install({ active: active(20) })              // 100 + 200 + 50: past the 300 of level 2
    act(() => finishWorkout())
    mountTopSheet()
    expect(document.body.querySelector('.levelup')).toBeNull()
    act(() => { vi.advanceTimersByTime(1600) })
    const overlay = document.body.querySelector('.levelup')
    expect(overlay.textContent).toContain('Level up!')
    expect(overlay.querySelector('.levelup-num').textContent).toBe('2')
    act(() => overlay.querySelector('button').click())
    expect(document.body.querySelector('.levelup')).toBeNull()
    expect(S().celebrated.level).toBe(2)
  })

  it('does not celebrate a level or a week that was celebrated before', () => {
    install({ active: active(20), celebrated: { level: 4, week: '2026-09-14' } })
    act(() => finishWorkout())
    const host = mountTopSheet()
    act(() => { vi.advanceTimersByTime(3000) })
    expect(document.body.querySelector('.levelup')).toBeNull()
    // The streak is still stated, at its value, without counting up to it again.
    expect(host.querySelector('.reward-streak .n').textContent).toBe('1 week streak')
    expect(S().celebrated).toEqual({ level: 4, week: '2026-09-14' })
  })

  it('a second workout in a week whose goal is met earns XP but no second streak tick', () => {
    install()
    act(() => finishWorkout())
    act(() => { useUI.setState({ sheets: [] }); useStore.getState().update(s => { s.active = { ...active(1), id: 'second' } }) })
    act(() => finishWorkout())
    const host = mountTopSheet()
    act(() => { vi.advanceTimersByTime(3000) })
    expect(host.querySelector('.reward-xp').textContent).toBe('+110 XP')
    expect(host.querySelector('.reward-streak')).toBeNull()
    expect(host.querySelector('.reward-badges')).toBeNull()               // and no tier crossed
    expect(document.body.querySelector('canvas.confetti')).toBeNull()      // no PR this time
  })

  it('with motion off shows the final numbers at once and throws no confetti', () => {
    window.matchMedia = q => ({ matches: /reduced-motion/.test(q), media: q, addEventListener() {}, removeEventListener() {} })
    install({ active: active(20) })
    act(() => finishWorkout())
    const host = mountTopSheet()
    expect(host.querySelector('.reward-xp').textContent).toBe('+350 XP')
    expect(host.querySelector('.reward-streak .n').textContent).toBe('1 week streak')
    expect(document.body.querySelector('canvas')).toBeNull()
    act(() => { vi.advanceTimersByTime(500) })
    expect(document.body.querySelector('.levelup-num').textContent).toBe('2')
  })

  it('is the plain summary with the setting off, and remembers nothing', () => {
    install({ gamify: false, active: active(20) })
    act(() => finishWorkout())
    const host = mountTopSheet()
    act(() => { vi.advanceTimersByTime(3000) })
    expect(host.textContent).toContain('Workout complete!')
    expect(host.querySelector('.reward')).toBeNull()
    expect(document.body.querySelector('canvas')).toBeNull()
    expect(document.body.querySelector('.levelup')).toBeNull()
    expect(S().celebrated).toEqual({ level: 0, week: '' })
    expect(S().workouts).toHaveLength(1)
  })
})
