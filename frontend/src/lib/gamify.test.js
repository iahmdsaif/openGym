import { describe, expect, it } from 'vitest'
import {
  weeklyGoal, streakInfo, weekDots, workoutXP, totalXP, streakMultiplier, xpForLevel, levelInfo, tierOf,
  gamifySummary, workoutReward, celebrationsDue, markCelebrated, mergeCelebrated, gamifyOn,
  FREEZE_MAX, XP_WORKOUT, XP_SET, XP_PR,
} from './gamify.js'
import { isoOf } from './format.js'

// 2026-06-01 is a Monday. NOW is the Wednesday of the week that starts on Monday 2026-06-29
// (Sunday-first: the week that starts on Sunday 2026-06-28).
const NOW = new Date('2026-07-01T12:00:00')
const day = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return isoOf(d) }
// The Monday `k` weeks before the current week's.
const monday = k => day('2026-06-29', -7 * k)

let seq = 0
const set = (extra = {}) => ({ w: 50, r: 8, done: true, ...extra })
const workout = (d, { sets = 3, warm = 0, prs = [], id } = {}) => ({
  id: id || 'w' + (++seq), d, start: +new Date(d + 'T10:00:00'), end: +new Date(d + 'T11:00:00'), prs,
  entries: [{ id: 'bench', sets: [...Array.from({ length: warm }, () => set({ phase: 'warmup' })), ...Array.from({ length: sets }, () => set())] }],
})
const state = (workouts = [], extra = {}) => ({ workouts, routines: [], week: {}, dayPlan: {}, weekStart: 1, ...extra })
// A plan of `n` training days a week, Monday first.
const plan = n => ({ routines: [{ id: 'r1', name: 'A', ex: [{ id: 'bench' }] }], week: Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, ['r1']])) })
// One workout in each of the weeks `ks` weeks ago (0 = the current week), on its Monday.
const weeksAgo = ks => ks.map(k => workout(monday(k)))

describe('weeklyGoal', () => {
  it('is 1 with no plan, and the number of scheduled days with one', () => {
    expect(weeklyGoal(state())).toBe(1)
    expect(weeklyGoal(state([], plan(3)))).toBe(3)
  })
  it('counts a combined day once and ignores empty days and deleted routines', () => {
    const S = state([], { routines: [{ id: 'a' }, { id: 'b' }], week: { 1: ['a', 'b'], 2: [], 3: ['gone'], 4: 'b' } })
    expect(weeklyGoal(S)).toBe(2)
  })
})

describe('streakInfo', () => {
  it('is all zero on an empty history', () => {
    const s = streakInfo(state(), NOW)
    expect(s).toMatchObject({ goal: 1, current: 0, best: 0, freezes: 0, thisWeek: 0, goalMet: false, weeks: [] })
    expect(streakInfo({}, NOW).current).toBe(0)
  })

  it('grows by one per goal-hit week and the unfinished current week never breaks it', () => {
    const s = streakInfo(state(weeksAgo([3, 2, 1])), NOW)
    expect(s.current).toBe(3)
    expect(s.weeks.map(w => w.status)).toEqual(['hit', 'hit', 'hit', 'open'])
    expect(s.goalMet).toBe(false)
  })

  it('counts the current week the moment its goal is met', () => {
    const s = streakInfo(state(weeksAgo([2, 1, 0])), NOW)
    expect(s.current).toBe(3)
    expect(s.goalMet).toBe(true)
    expect(s.weeks.at(-1).status).toBe('hit')
  })

  it('needs the planned number of workouts, wherever in the week they fall', () => {
    const S = state([
      workout(monday(2)), workout(day(monday(2), 5)), workout(day(monday(2), 6)),   // 3 → hit
      workout(monday(1)), workout(day(monday(1), 1)),                                // 2 → miss
      workout(monday(0)),
    ], plan(3))
    const s = streakInfo(S, NOW)
    expect(s.weeks.map(w => w.status)).toEqual(['hit', 'miss', 'open'])
    expect(s.current).toBe(0)
    expect(s.best).toBe(1)
    expect(s.thisWeek).toBe(1)
  })

  it('a missed week without a freeze resets the streak; best remembers', () => {
    const s = streakInfo(state(weeksAgo([5, 4, 3, 1])), NOW)
    expect(s.weeks.map(w => w.status)).toEqual(['hit', 'hit', 'hit', 'miss', 'hit', 'open'])
    expect(s.current).toBe(1)
    expect(s.best).toBe(3)
    expect(s.freezes).toBe(0)
  })

  it('earns a freeze after 4 goal-hit weeks in a row and spends it on a missed week', () => {
    const earned = streakInfo(state(weeksAgo([4, 3, 2, 1])), NOW)
    expect(earned).toMatchObject({ current: 4, freezes: 1 })
    // Weeks 6..3 hit (freeze earned), week 2 missed, week 1 hit.
    const s = streakInfo(state(weeksAgo([6, 5, 4, 3, 1])), NOW)
    expect(s.weeks.map(w => w.status)).toEqual(['hit', 'hit', 'hit', 'hit', 'frozen', 'hit', 'open'])
    expect(s.current).toBe(5)          // survived, did not grow in the frozen week
    expect(s.freezes).toBe(0)
  })

  it('a freeze covers one week only: two missed weeks on one freeze reset', () => {
    const s = streakInfo(state(weeksAgo([6, 5, 4, 3])), NOW)
    expect(s.weeks.map(w => w.status)).toEqual(['hit', 'hit', 'hit', 'hit', 'frozen', 'miss', 'open'])
    expect(s.current).toBe(0)
    expect(s.best).toBe(4)
  })

  it('holds at most two freezes', () => {
    const s = streakInfo(state(weeksAgo(Array.from({ length: 16 }, (_, i) => 16 - i))), NOW)
    expect(s.current).toBe(16)
    expect(s.freezes).toBe(FREEZE_MAX)
    // Both get spent on two missed weeks in a row, and a third breaks it.
    const gap = streakInfo(state(weeksAgo(Array.from({ length: 16 }, (_, i) => 19 - i))), NOW)
    expect(gap.weeks.slice(-4).map(w => w.status)).toEqual(['frozen', 'frozen', 'miss', 'open'])
    expect(gap.current).toBe(0)
  })

  it('the run towards the next freeze restarts after a frozen week', () => {
    // 4 hits (freeze), frozen, then 3 hits: no second freeze yet.
    const s = streakInfo(state(weeksAgo([8, 7, 6, 5, 3, 2, 1])), NOW)
    expect(s).toMatchObject({ current: 7, freezes: 0 })
    expect(streakInfo(state(weeksAgo([9, 8, 7, 6, 4, 3, 2, 1])), NOW)).toMatchObject({ current: 8, freezes: 1 })
  })

  it('follows the week-start setting across a boundary', () => {
    // Sunday 2026-06-21 and Monday 2026-06-22: one week Sunday-first, two weeks Monday-first.
    const ws = [workout('2026-06-21'), workout('2026-06-22')]
    const mon = streakInfo(state(ws, { weekStart: 1 }), NOW)
    expect(mon.weeks.map(w => [w.key, w.count])).toEqual([['2026-06-15', 1], ['2026-06-22', 1], ['2026-06-29', 0]])
    expect(mon.current).toBe(2)
    const sun = streakInfo(state(ws, { weekStart: 0 }), NOW)
    expect(sun.weeks.map(w => [w.key, w.count])).toEqual([['2026-06-21', 2], ['2026-06-28', 0]])
    expect(sun.current).toBe(1)
  })

  it('on the first day of a new week last week still counts', () => {
    const S = state([workout('2026-06-28')])           // a Sunday
    expect(streakInfo(S, new Date('2026-06-29T00:30:00')).current).toBe(1)   // Monday-first: new week, open
    expect(streakInfo({ ...S, weekStart: 0 }, new Date('2026-06-28T23:00:00'))).toMatchObject({ current: 1, goalMet: true })
  })

  it('recomputes when a workout is deleted or moved', () => {
    const ws = weeksAgo([3, 2, 1])
    expect(streakInfo(state(ws), NOW).current).toBe(3)
    expect(streakInfo(state(ws.filter((_, i) => i !== 1)), NOW).current).toBe(1)
    const moved = ws.map((w, i) => (i === 1 ? { ...w, d: day(monday(1), 2) } : w))   // into last week
    expect(streakInfo(state(moved), NOW).weeks.map(w => w.status)).toEqual(['hit', 'miss', 'hit', 'open'])
  })

  it('ignores a workout dated in a future week and falls back to start for a broken date', () => {
    const future = workout(day(monday(0), 9))
    expect(streakInfo(state([future]), NOW)).toMatchObject({ current: 0, weeks: [] })
    const s = streakInfo(state([{ ...workout(monday(1)), d: 'nope' }]), NOW)
    expect(s.current).toBe(1)
  })

  it('does not mutate the state', () => {
    const S = state(weeksAgo([2, 1, 0]), plan(1))
    const before = structuredClone(S)
    gamifySummary(S, NOW); workoutReward(S, S.workouts[2], NOW)
    expect(S).toEqual(before)
  })
})

describe('weekDots', () => {
  it('lists the current week in the user\'s order with trained, planned, rest and today', () => {
    const S = state([workout('2026-06-29')], plan(3))      // plan: Mon Tue Wed
    const dots = weekDots(S, NOW)
    expect(dots.map(d => d.iso)).toEqual(['2026-06-29', '2026-06-30', '2026-07-01', '2026-07-02', '2026-07-03', '2026-07-04', '2026-07-05'])
    expect(dots.map(d => d.state)).toEqual(['trained', 'planned', 'planned', 'rest', 'rest', 'rest', 'rest'])
    expect(dots.map(d => d.today)).toEqual([false, false, true, false, false, false, false])
    expect(dots[1].past).toBe(true)
    expect(dots[2].past).toBe(false)
  })
  it('starts on Sunday when the week does, and honours a per-date override', () => {
    const S = state([], { ...plan(1), weekStart: 0, dayPlan: { '2026-06-29': 'rest', '2026-07-03': 'r1' } })
    const dots = weekDots(S, NOW)
    expect(dots[0]).toMatchObject({ iso: '2026-06-28', wd: 0 })
    expect(dots.map(d => d.state)).toEqual(['rest', 'rest', 'rest', 'rest', 'rest', 'planned', 'rest'])
  })
  it('works on a state with no plan keys at all', () => {
    expect(weekDots({ workouts: [] }, NOW).every(d => d.state === 'rest')).toBe(true)
  })
})

describe('XP', () => {
  it('pays for the workout, work sets and PRs — warm-ups and volume do not count', () => {
    expect(workoutXP(workout('2026-06-01', { sets: 5, warm: 2, prs: ['bench'] }))).toEqual({
      workout: XP_WORKOUT, sets: 5 * XP_SET, prs: XP_PR, bonus: 0, total: 200,
    })
    const light = workout('2026-06-01', { sets: 4 }), heavy = structuredClone(light)
    heavy.entries[0].sets.forEach(s => { s.w = 300; s.r = 20 })
    expect(workoutXP(heavy).total).toBe(workoutXP(light).total)
  })
  it('earns nothing with no completed set, and only counts sets that are done', () => {
    expect(workoutXP({ entries: [] }).total).toBe(0)
    expect(workoutXP(null).total).toBe(0)
    const w = workout('2026-06-01', { sets: 4 })
    w.entries[0].sets[3].done = false
    expect(workoutXP(w).sets).toBe(3 * XP_SET)
  })
  it('counts each side of a per-side set and a PR id once', () => {
    const side = { w: 10, r: 8, done: true }
    const w = { prs: ['a', 'a'], entries: [{ id: 'a', sets: [{ w: 10, r: 8, done: true, sides: { L: side, R: { ...side, done: false } } }] }] }
    expect(workoutXP(w)).toMatchObject({ sets: XP_SET, prs: XP_PR })
  })
  it('applies a modest, capped streak multiplier', () => {
    expect(streakMultiplier(0)).toBe(1)
    expect(streakMultiplier(2)).toBeCloseTo(1.1)
    expect(streakMultiplier(50)).toBeCloseTo(1.25)
    const w = workout('2026-06-01', { sets: 10 })
    expect(workoutXP(w, 4)).toMatchObject({ bonus: 40, total: 240 })
  })
  it('totals the history with the streak that stood when each week began', () => {
    const S = state(weeksAgo([2, 1, 0]))          // 130 each; streak entering: 0, 1, 2
    expect(totalXP(S, NOW)).toBe(130 + Math.round(130 * 1.05) + Math.round(130 * 1.1))
    expect(totalXP(state(), NOW)).toBe(0)
  })
  it('a second workout in a week is not re-rated by the first one meeting the goal', () => {
    const a = workout(monday(0)), b = workout(day(monday(0), 1))
    expect(totalXP(state([a, b]), NOW)).toBe(2 * totalXP(state([a]), NOW))
  })
})

describe('levels', () => {
  it('start at 1 and steepen', () => {
    expect(xpForLevel(1)).toBe(0)
    expect([2, 3, 4, 10].map(xpForLevel)).toEqual([300, 700, 1200, 6300])
    const costs = [1, 2, 3, 4, 5].map(n => xpForLevel(n + 1) - xpForLevel(n))
    expect(costs).toEqual([300, 400, 500, 600, 700])
  })
  it('reads level and progress from total XP, exact at the boundaries', () => {
    expect(levelInfo(0)).toMatchObject({ level: 1, tier: 'Rookie', into: 0, need: 300, pct: 0, toNext: 300 })
    expect(levelInfo(299).level).toBe(1)
    expect(levelInfo(300)).toMatchObject({ level: 2, into: 0, need: 400 })
    expect(levelInfo(500)).toMatchObject({ level: 2, into: 200, pct: 0.5, toNext: 200 })
    for (let level = 1; level <= 120; level++) {
      expect(levelInfo(xpForLevel(level)).level).toBe(level)
      if (level > 1) expect(levelInfo(xpForLevel(level) - 1).level).toBe(level - 1)
    }
    expect(levelInfo(-5).level).toBe(1)
    expect(levelInfo(undefined).level).toBe(1)
  })
  it('names the tiers', () => {
    expect([1, 4, 5, 10, 19, 20, 49, 50, 99].map(l => tierOf(l).name))
      .toEqual(['Rookie', 'Rookie', 'Regular', 'Athlete', 'Contender', 'Warrior', 'Titan', 'Legend', 'Legend'])
  })
})

describe('workoutReward', () => {
  it('reports the XP of a first workout, the streak tick and the level bar', () => {
    const w = workout(monday(0), { sets: 12, prs: ['bench', 'squat'] })     // 100 + 120 + 100
    const r = workoutReward(state([w]), w, NOW)
    expect(r).toMatchObject({ xp: 320, streakBefore: 0, streakAfter: 1, streakGrew: true, goalMet: true, levelUp: true, freezeEarned: false })
    expect(r.parts).toEqual({ workout: 100, sets: 120, prs: 100, bonus: 0, total: 320 })
    expect(r.before).toMatchObject({ level: 1, into: 0 })
    expect(r.after).toMatchObject({ level: 2, into: 20 })
    expect(r.week).toBe('2026-06-29')
  })
  it('does not tick the streak until the workout that meets the weekly goal', () => {
    const a = workout(monday(0)), b = workout(day(monday(0), 1))
    const first = workoutReward(state([a], plan(2)), a, NOW)
    expect(first).toMatchObject({ streakGrew: false, goalMet: false, xp: 130 })
    const second = workoutReward(state([a, b], plan(2)), b, NOW)
    expect(second).toMatchObject({ streakGrew: true, goalMet: true, streakAfter: 1 })
    // A third in the same week is a bonus, not a second tick.
    const c = workout(day(monday(0), 2))
    expect(workoutReward(state([a, b, c], plan(2)), c, NOW)).toMatchObject({ streakGrew: false, goalMet: false })
  })
  it('says when the workout earned a freeze', () => {
    const ws = weeksAgo([3, 2, 1, 0])
    expect(workoutReward(state(ws), ws[3], NOW)).toMatchObject({ freezeEarned: true, freezes: 1, streakAfter: 4 })
  })
  it('a workout logged into a missed past week can repair the streak', () => {
    const ws = weeksAgo([3, 1]), fill = workout(monday(2))
    const r = workoutReward(state([...ws, fill]), fill, NOW)
    expect(r).toMatchObject({ streakBefore: 1, streakAfter: 3, streakGrew: true, goalMet: true, week: monday(2) })
    expect(r.xp).toBeGreaterThan(r.parts.total)       // later weeks' multiplier moved too
  })
  it('matches by id, so a stored copy of the workout is found', () => {
    const w = workout(monday(0), { id: 'same' })
    expect(workoutReward(state([structuredClone(w)]), w, NOW).xp).toBe(130)
  })
})

describe('celebrations', () => {
  const w = workout(monday(0), { sets: 20 })
  const reward = workoutReward(state([w]), w, NOW)
  it('are due once: a level only above the highest celebrated, a streak tick once per week', () => {
    expect(celebrationsDue({}, reward)).toEqual({ levelUp: true, streak: true })
    const celebrated = markCelebrated({}, reward)
    expect(celebrated).toEqual({ level: 2, week: '2026-06-29' })
    expect(celebrationsDue({ celebrated }, reward)).toEqual({ levelUp: false, streak: false })
    expect(celebrationsDue({ celebrated: { level: 5, week: '' } }, reward)).toEqual({ levelUp: false, streak: true })
  })
  it('never moves backwards, and tolerates a malformed record', () => {
    expect(markCelebrated({ celebrated: { level: 9, week: '2026-12-28' } }, reward)).toEqual({ level: 9, week: '2026-12-28' })
    expect(markCelebrated({ celebrated: 'x' }, { after: { level: 3 }, streakGrew: false, week: '2026-06-29' })).toEqual({ level: 3, week: '' })
    expect(celebrationsDue(null, null)).toEqual({ levelUp: false, streak: false })
  })
  it('merges two copies to the further-along one', () => {
    expect(mergeCelebrated({ level: 4, week: '2026-06-01' }, { level: 2, week: '2026-06-29' })).toEqual({ level: 4, week: '2026-06-29' })
    expect(mergeCelebrated(undefined, { level: 1 })).toEqual({ level: 1, week: '' })
  })
})

describe('gamifySummary and the switch', () => {
  it('bundles streak, XP, level and dots', () => {
    const g = gamifySummary(state(weeksAgo([1, 0])), NOW)
    expect(g.streak.current).toBe(2)
    expect(g.xp).toBe(130 + Math.round(130 * 1.05))
    expect(g.level.level).toBe(1)
    expect(g.dots).toHaveLength(7)
  })
  it('is on unless switched off', () => {
    expect(gamifyOn({})).toBe(true)
    expect(gamifyOn({ gamify: true })).toBe(true)
    expect(gamifyOn({ gamify: false })).toBe(false)
  })
})
