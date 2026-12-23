// @vitest-environment happy-dom
// Focus: the workout one set at a time. Same session, same handlers as the cards — these check
// what the screen shows and that a tick, a rest and the fallbacks go the way a card's would.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Workout from './Workout.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { swapAlternatives } from '../lib/focus.js'
import { swapActiveWorkoutExercise } from '../sheets.jsx'

vi.mock('../lib/sound.js', () => ({ beep: vi.fn(), vibrate: vi.fn(), unlock: vi.fn(), chime: vi.fn() }))
vi.mock('../lib/api.js', () => ({ api: vi.fn(() => Promise.resolve({})), beacon: vi.fn() }))

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const clone = v => JSON.parse(JSON.stringify(v))
const BENCH = '0025', ROW = '0027'
const reps = (id, n, w = 60, r = 8) => ({ id, target: { sets: n, reps: r, weight: w, mode: 'reps' }, sets: Array.from({ length: n }, () => ({ w, r, done: false })) })

let root, host
function mount(entries, over = {}) {
  const S = clone(DEF)
  Object.assign(S, { restSec: 90, sound: false, effort: 'none' }, over.S)
  S.active = { id: 'a', d: '2026-08-11', start: Date.now(), routineId: null, name: 'Push', bw: null, cur: 0, entries, ...over.active }
  useStore.setState({ S, user: null })
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  act(() => root.render(<MemoryRouter><Workout /></MemoryRouter>))
}
const A = () => useStore.getState().S.active
const q = sel => host.querySelector(sel)
const click = el => act(() => { el.click() })
const button = text => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === text)

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  useUI.getState().stopRest(); useUI.getState().stopWork()
  useUI.setState({ sheets: [], toastMsg: '', timer: null, work: null })
})
afterEach(() => { act(() => root?.unmount()); host?.remove(); useUI.getState().stopRest(); document.body.className = ''; vi.useRealTimers() })

describe('workout — focus', () => {
  it('is where a new profile starts, and shows only the set in front of you', () => {
    expect(DEF.workoutView).toBe('focus')
    mount([reps(BENCH, 3), reps(ROW, 2)])
    expect(q('.focus-set').textContent).toBe('Set 1 of 3')
    expect(q('.focus-name').textContent.toLowerCase()).toContain('bench')
    expect([...host.querySelectorAll('.focus-num input')].map(i => i.value)).toEqual(['60', '8'])
    // One button; no set table, no media, no chips.
    expect(q('.focus-go').textContent).toBe('Set done')
    expect(q('.setrow')).toBeNull()
    expect(q('.exmedia')).toBeNull()
    // The session's exercises as segments: the current one marked.
    expect([...host.querySelectorAll('.wseg i')].map(i => i.className)).toEqual(['n', ''])
  })

  it('steps the weight by the exercise\'s increment and the reps by one, and takes typed numbers', () => {
    mount([reps(BENCH, 3)])
    const [wMinus, wPlus, rMinus, rPlus] = [...host.querySelectorAll('.focus-num .pm button')]
    click(wPlus); click(wPlus); click(rMinus)
    expect(A().entries[0].sets[0]).toMatchObject({ w: 65, r: 7 })
    // A changed weight carries to the sets after it, as it does on a card.
    expect(A().entries[0].sets.map(s => s.w)).toEqual([65, 65, 65])
    click(wMinus); click(rPlus)
    expect(A().entries[0].sets[0]).toMatchObject({ w: 62.5, r: 8 })
    const input = host.querySelector('.focus-num input')
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '71,5')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(A().entries[0].sets[0].w).toBe(71.5)
  })

  it('a tick logs the set and the rest takes the screen; skipping it brings the next set', () => {
    mount([reps(BENCH, 2), reps(ROW, 1)])
    click(q('.focus-go'))
    expect(A().entries[0].sets.map(s => s.done)).toEqual([true, false])
    const rest = q('.frest')
    expect(rest).toBeTruthy()
    expect(q('.frest-t').textContent).toBe('1:30')
    expect(rest.textContent).toContain('Up next')
    expect(rest.textContent).toContain('Set 2 of 2')
    expect(rest.textContent).toContain('60 kg × 8')
    expect(q('.focus')).toBeNull()
    // The bar the other layouts use stands down while the rest is the screen.
    expect(document.body.classList.contains('focus-rest')).toBe(true)
    click(button('+15s'))
    expect(q('.frest-t').textContent).toBe('1:45')
    click(button('Skip'))
    expect(q('.frest')).toBeNull()
    expect(document.body.classList.contains('focus-rest')).toBe(false)
    expect(q('.focus-set').textContent).toBe('Set 2 of 2')
  })

  it('counts work sets and names a warm-up', () => {
    const e = reps(BENCH, 2)
    e.sets.unshift({ w: 30, r: 8, done: false, phase: 'warmup' })
    mount([e])
    expect(q('.focus-set').textContent).toBe('Warm-up')
    act(() => { useStore.getState().update(s => { s.active.entries[0].sets[0].done = true }) })
    expect(q('.focus-set').textContent).toBe('Set 1 of 2')
  })

  it('an exercise with every set done says so and offers the next one, or the finish', () => {
    const done = reps(BENCH, 2); done.sets.forEach(s => { s.done = true })
    mount([done, reps(ROW, 1)])
    expect(q('.focus.done .focus-set').textContent).toBe('Done')
    expect([...host.querySelectorAll('.focus-donelist span')].map(s => s.textContent)).toEqual(['60 kg × 8', '60 kg × 8'])
    click(q('.focus-go'))
    expect(A().cur).toBe(1)
    expect(q('.focus-set').textContent).toBe('Set 1 of 1')
    expect([...host.querySelectorAll('.wseg i')].map(i => i.className)).toEqual(['d', 'n'])
  })

  it('Details opens the full card for the exercise, and Back returns', () => {
    mount([reps(BENCH, 3)])
    click(button('Details'))
    expect(q('.focus')).toBeNull()
    expect(host.querySelectorAll('.setrow').length).toBe(3)
    expect(button('Add exercise')).toBeTruthy()
    click(button('Back'))
    expect(q('.focus-set').textContent).toBe('Set 1 of 3')
  })

  it('the exercise\'s picture beside the set opens the exercise over it, without leaving the set', () => {
    mount([reps(BENCH, 3)])
    const thumb = q('.focus-thumb')
    expect(thumb.querySelector('.thumb')).toBeTruthy()
    click(thumb)
    expect(useUI.getState().sheets).toHaveLength(1)
    expect(q('.focus-set').textContent).toBe('Set 1 of 3')
  })

  it('what is not two numbers opens as the ordinary card: a hold, a superset', () => {
    mount([{ id: '0001', target: { sets: 2, sec: 45, mode: 'time' }, sets: [{ sec: 45, done: false }, { sec: 45, done: false }] }])
    expect(q('.focus')).toBeNull()
    expect(host.querySelectorAll('.setrow').length).toBe(2)
    act(() => root.unmount()); host.remove()
    mount([{ ...reps(BENCH, 1), sg: 'x' }, { ...reps(ROW, 1), sg: 'x' }])
    expect(q('.focus')).toBeNull()
    expect(host.querySelectorAll('.setrow').length).toBe(2)
  })

  it('leaves the other layouts as they were', () => {
    mount([reps(BENCH, 3)], { S: { workoutView: 'cards' } })
    expect(q('.focus')).toBeNull()
    expect(q('.wprog')).toBeTruthy()
    expect(host.querySelectorAll('.setrow').length).toBe(3)
  })
  it('offers stand-ins from the set screen until a set is logged, and one tap swaps', () => {
    mount([reps(BENCH, 2), reps(ROW, 2)])
    click(q('.focus-swap'))
    expect(useUI.getState().sheets).toHaveLength(1)
    act(() => { useUI.setState({ sheets: [] }) })
    const alt = swapAlternatives(useStore.getState().S, BENCH)[0].ex
    act(() => { swapActiveWorkoutExercise(0, alt) })
    expect(A().entries[0].id).toBe(alt.id)
    expect(A().entries).toHaveLength(2)
    click(q('.focus-go'))
    act(() => { useUI.getState().stopRest() })
    expect(q('.focus-swap')).toBeNull()
  })

  it('says a record is in sight before the lift, and not when the set only matches', () => {
    const past = { id: 'p', d: '2026-08-01', start: 1, end: 2, name: 'Push', entries: [{ id: BENCH, target: { sets: 1, reps: 8, weight: 60, mode: 'reps' }, sets: [{ w: 60, r: 8, done: true }] }] }
    mount([reps(BENCH, 2)], { S: { workouts: [past] } })
    expect(q('.focus-rec')).toBeNull()
    click([...host.querySelectorAll('.focus-num .pm button')][3])
    expect(q('.focus-rec').textContent).toContain('New record')
    expect(q('.focus-rec').textContent).toContain('60 kg × 8')
    expect(q('.focus.rec')).toBeTruthy()
  })

  it('shows the muscles filling in once an exercise is done', () => {
    mount([{ ...reps(BENCH, 1), sets: [{ w: 60, r: 8, done: true }] }, reps(ROW, 2)])
    expect(q('.focus.done .focus-body')).toBeTruthy()
    expect(q('.focus-mus').textContent).toContain('Chest')
    expect(q('.focus-mus').textContent).toContain('1 of 1 sets')
  })
})
