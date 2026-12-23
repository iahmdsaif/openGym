import { describe, expect, it } from 'vitest'
import { FAMILIES, achievementValues, achievements, achievementCount, achievementsUnlockedBy } from './achievements.js'
import { isoOf } from './format.js'

const NOW = new Date('2026-07-01T12:00:00')      // a Wednesday; its week starts Monday 2026-06-29
const monday = k => { const d = new Date('2026-06-29T12:00:00'); d.setDate(d.getDate() - 7 * k); return isoOf(d) }
let seq = 0
const workout = (d, { sets = 3, prs = [], ex = 'bench', hour = 10, warm = 0 } = {}) => ({
  id: 'w' + (++seq), d, start: +new Date(`${d}T${String(hour).padStart(2, '0')}:00:00`), prs,
  entries: [{ id: ex, sets: [...Array.from({ length: warm }, () => ({ w: 20, r: 5, done: true, phase: 'warmup' })), ...Array.from({ length: sets }, () => ({ w: 50, r: 8, done: true }))] }],
})
const state = (workouts = [], extra = {}) => ({ workouts, routines: [], week: {}, dayPlan: {}, weekStart: 1, ...extra })
const by = (list, id) => list.find(a => a.id === id)

describe('achievementValues', () => {
  it('is all zero (level 1) on an empty history', () => {
    expect(achievementValues(state(), NOW)).toEqual({ workouts: 0, streak: 0, prs: 0, sets: 0, variety: 0, early: 0, late: 0, level: 1 })
    expect(achievementValues({}, NOW).workouts).toBe(0)
  })
  it('counts workouts, work sets, PRs, distinct exercises and the best streak', () => {
    const S = state([
      workout(monday(3), { prs: ['bench'], warm: 2 }),
      workout(monday(2), { ex: 'squat', prs: ['squat', 'squat'] }),
      workout(monday(0), { sets: 5 }),
    ])
    expect(achievementValues(S, NOW)).toMatchObject({ workouts: 3, sets: 11, prs: 2, variety: 2, streak: 2 })
  })
  it('ignores a workout with nothing done, and an exercise with no done set', () => {
    const empty = { id: 'e', d: monday(0), start: 1, entries: [] }
    const half = workout(monday(0))
    half.entries.push({ id: 'row', sets: [{ w: 40, r: 8, done: false }] })
    expect(achievementValues(state([empty, half]), NOW)).toMatchObject({ workouts: 1, variety: 1 })
  })
  it('reads early and late sessions off the start time, and skips a workout without one', () => {
    const S = state([
      workout(monday(0), { hour: 6 }), workout(monday(0), { hour: 7 }),
      workout(monday(0), { hour: 20 }), workout(monday(0), { hour: 21 }), workout(monday(0), { hour: 23 }),
      { ...workout(monday(0)), start: undefined },
    ])
    expect(achievementValues(S, NOW)).toMatchObject({ early: 1, late: 2, workouts: 6 })
  })
  it('keeps the best streak after it broke', () => {
    const S = state([5, 4, 3].map(k => workout(monday(k))))
    expect(achievementValues(S, NOW).streak).toBe(3)
  })
})

describe('achievements', () => {
  it('lists every family with its tier reached, the next one and the way there', () => {
    const S = state(Array.from({ length: 12 }, (_, i) => workout(monday(i % 3), { sets: 10 })))
    const list = achievements(S, NOW)
    expect(list.map(a => a.id)).toEqual(FAMILIES.map(f => f.id))
    expect(by(list, 'workouts')).toMatchObject({ value: 12, unlocked: 2, reached: 10, next: 25 })
    expect(by(list, 'workouts').pct).toBeCloseTo(2 / 15)
    expect(by(list, 'sets')).toMatchObject({ value: 120, unlocked: 1, reached: 100, next: 500 })
    expect(by(list, 'prs')).toMatchObject({ value: 0, unlocked: 0, reached: null, next: 1, pct: 0 })
    expect(by(list, 'streak')).toMatchObject({ value: 3, reached: null, next: 4, pct: 0.75 })
  })
  it('a family with every tier reached has no next and a full bar', () => {
    const S = state(Array.from({ length: 50 }, () => workout(monday(0), { hour: 5 })))
    expect(by(achievements(S, NOW), 'early')).toMatchObject({ unlocked: 4, reached: 50, next: null, pct: 1 })
  })
  it('counts unlocked tiers across the families', () => {
    const list = achievements(state([workout(monday(0), { prs: ['bench'] })]), NOW)
    expect(achievementCount(list)).toEqual({ unlocked: 2, total: FAMILIES.reduce((n, f) => n + f.tiers.length, 0) })
    expect(achievementCount(achievements(state(), NOW)).unlocked).toBe(0)
  })
  it('tiers rise within each family and ids are unique', () => {
    for (const f of FAMILIES) expect(f.tiers).toEqual([...f.tiers].sort((a, b) => a - b))
    expect(new Set(FAMILIES.map(f => f.id)).size).toBe(FAMILIES.length)
  })
  it('does not mutate the state, and follows a deleted workout back down', () => {
    const ws = Array.from({ length: 10 }, () => workout(monday(0)))
    const S = state(ws), before = structuredClone(S)
    expect(by(achievements(S, NOW), 'workouts').reached).toBe(10)
    expect(S).toEqual(before)
    expect(by(achievements(state(ws.slice(1)), NOW), 'workouts').reached).toBe(1)
  })
})

describe('achievementsUnlockedBy', () => {
  it('names what the first workout unlocked', () => {
    const w = workout(monday(0), { prs: ['bench'], hour: 6 })
    expect(achievementsUnlockedBy(state([w]), w, NOW)).toEqual([
      { id: 'workouts', icon: 'dumbbell', name: 'Workouts', tier: 1 },
      { id: 'prs', icon: 'trophy', name: 'PRs', tier: 1 },
      { id: 'early', icon: 'sun', name: 'Early bird', tier: 1 },
    ])
  })
  it('is empty when the workout crossed no tier, and names the tenth workout', () => {
    const ws = Array.from({ length: 10 }, () => workout(monday(0)))
    expect(achievementsUnlockedBy(state(ws.slice(0, 9)), ws[8], NOW)).toEqual([])
    expect(achievementsUnlockedBy(state(ws), ws[9], NOW).map(a => [a.id, a.tier])).toEqual([['workouts', 10]])
  })
  it('names the streak tier the workout completed', () => {
    const ws = [3, 2, 1, 0].map(k => workout(monday(k)))
    expect(achievementsUnlockedBy(state(ws), ws[3], NOW).map(a => [a.id, a.tier])).toEqual([['streak', 4]])
  })
  it('gives one line per family for a jump over several tiers', () => {
    const big = workout(monday(0), { sets: 600 })
    expect(achievementsUnlockedBy(state([big]), big, NOW).find(a => a.id === 'sets')).toMatchObject({ tier: 500 })
  })
})
