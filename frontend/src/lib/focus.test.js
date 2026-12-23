import { describe, expect, it } from 'vitest'
import { swapAlternatives, setRecord, muscleProgress, primaryMuscles } from './focus.js'
import { EXIDX } from './exercises.js'

const BENCH = '0025', ROW = '0027'
const entry = (id, sets) => ({ id, sets })
const done = (w, r) => ({ w, r, done: true })
const open = (w, r) => ({ w, r, done: false })
const hist = (id, ...sets) => ({ id: 'w' + Math.random(), d: '2026-01-05', start: 1, entries: [entry(id, sets)] })

describe('swapAlternatives', () => {
  it('offers three other exercises for the same target muscle', () => {
    const alts = swapAlternatives({ workouts: [] }, BENCH)
    expect(alts).toHaveLength(3)
    for (const a of alts) {
      expect(a.ex.id).not.toBe(BENCH)
      expect(a.ex.tg).toBe(EXIDX[BENCH].tg)
    }
  })
  it('spreads a first-time suggestion over different equipment', () => {
    const eq = swapAlternatives({ workouts: [] }, BENCH).map(a => a.ex.eq)
    expect(new Set(eq).size).toBe(3)
    expect(eq[0]).not.toBe(EXIDX[BENCH].eq)
  })
  it('puts an exercise you have done before first', () => {
    const known = Object.values(EXIDX).filter(e => e.tg === EXIDX[BENCH].tg && e.id !== BENCH).at(-1)
    const alts = swapAlternatives({ workouts: [hist(known.id, done(40, 8))] }, BENCH)
    expect(alts[0]).toMatchObject({ ex: { id: known.id }, times: 1 })
  })
  it('leaves out what is already in the session', () => {
    const first = swapAlternatives({ workouts: [] }, BENCH)[0].ex.id
    const alts = swapAlternatives({ workouts: [], active: { entries: [entry(BENCH, []), entry(first, [])] } }, BENCH)
    expect(alts.map(a => a.ex.id)).not.toContain(first)
  })
  it('prefers the same movement on other equipment, and what your routines already use', () => {
    const pulldown = Object.values(EXIDX).find(e => /^cable .*pulldown/.test(e.n) && e.tg === 'lats')
    expect(swapAlternatives({ workouts: [] }, pulldown.id).some(a => /pulldown/.test(a.ex.n))).toBe(true)
    const mine = Object.values(EXIDX).filter(e => e.tg === 'lats' && e.id !== pulldown.id).at(-1)
    expect(swapAlternatives({ workouts: [], routines: [{ id: 'r', ex: [{ id: mine.id }] }] }, pulldown.id)[0].ex.id).toBe(mine.id)
  })
  it('has nothing for an unknown exercise', () => {
    expect(swapAlternatives({ workouts: [] }, 'nope')).toEqual([])
  })
})

describe('setRecord', () => {
  const past = { workouts: [hist(BENCH, done(60, 8), done(65, 10))] }
  it('is a record when the weight beats the best', () => {
    expect(setRecord(past, entry(BENCH, [open(70, 5)]), 0)).toEqual({ best: { w: 65, r: 10 } })
  })
  it('is a record on more reps at the best weight', () => {
    expect(setRecord(past, entry(BENCH, [open(65, 11)]), 0)).toEqual({ best: { w: 65, r: 10 } })
  })
  it('is not one when it only matches, or is lighter', () => {
    expect(setRecord(past, entry(BENCH, [open(65, 10)]), 0)).toBeNull()
    expect(setRecord(past, entry(BENCH, [open(60, 20)]), 0)).toBeNull()
  })
  it('measures against the sets already done today', () => {
    const e = entry(BENCH, [done(70, 8), open(70, 8), open(70, 9)])
    expect(setRecord(past, e, 1)).toBeNull()
    expect(setRecord(past, e, 2)).toEqual({ best: { w: 70, r: 8 } })
  })
  it('needs a history, a work set and reps', () => {
    expect(setRecord({ workouts: [] }, entry(BENCH, [open(70, 5)]), 0)).toBeNull()
    expect(setRecord(past, entry(BENCH, [{ w: 90, r: 5, done: false, warm: true, type: 'warmup', warmup: true }]), 0)).toBeNull()
    expect(setRecord(past, entry(BENCH, [open(90, 0)]), 0)).toBeNull()
    expect(setRecord(past, entry(ROW, [open(90, 5)]), 0)).toBeNull()
  })
})

describe('muscleProgress', () => {
  it('counts work sets for the muscles each exercise mainly trains', () => {
    const active = { entries: [entry(BENCH, [done(60, 8), open(60, 8), open(60, 8)]), entry(ROW, [done(50, 8), done(50, 8)])] }
    const p = muscleProgress(active)
    const chest = primaryMuscles(active.entries[0])[0], back = primaryMuscles(active.entries[1])[0]
    expect(chest).toBe('chest')
    expect(p[chest]).toEqual({ done: 1, total: 3 })
    expect(p[back]).toEqual({ done: 2, total: 2 })
  })
  it('is empty without a session', () => {
    expect(muscleProgress(null)).toEqual({})
  })
})
