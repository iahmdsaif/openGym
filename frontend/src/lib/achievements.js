// Achievements: badges for milestones, each a family with rising tiers (10 workouts, 25, 50, …).
//
// Derived from the workout history on every read, like the rest of the motivation features
// (lib/gamify.js) — nothing is stored, so a sync, an edit or an import moves the badges with it.
// "Newly unlocked by this workout" is the state with the workout held against the state without
// it, the same way workoutReward reads XP.
import { workoutDay, doneUnits, workSetsDone } from './history.js'
import { streakInfo, totalXP, levelInfo } from './gamify.js'

export const EARLY_BEFORE_HOUR = 7     // a workout started before 07:00 is an early one
export const LATE_FROM_HOUR = 21       // … and from 21:00 on a late one

// `name` is the English source string, translated where it is shown (t(name)); `hint` likewise,
// for the families whose name does not say what is counted.
export const FAMILIES = [
  { id: 'workouts', icon: 'dumbbell', name: 'Workouts', tiers: [1, 10, 25, 50, 100, 250, 500, 1000] },
  { id: 'streak', icon: 'flame', name: 'Week streak', tiers: [4, 8, 12, 26, 52, 104] },
  { id: 'prs', icon: 'trophy', name: 'PRs', tiers: [1, 10, 25, 50, 100, 250] },
  { id: 'level', icon: 'crown', name: 'Level', tiers: [5, 10, 15, 20, 30, 40, 50] },
  { id: 'sets', icon: 'bolt', name: 'Work sets', tiers: [100, 500, 1000, 2500, 5000, 10000] },
  { id: 'variety', icon: 'star', name: 'Different exercises', tiers: [10, 25, 50, 100] },
  { id: 'early', icon: 'sun', name: 'Early bird', hint: 'Workouts started before 7 am', tiers: [1, 10, 25, 50] },
  { id: 'late', icon: 'moon', name: 'Night owl', hint: 'Workouts started after 9 pm', tiers: [1, 10, 25, 50] },
]

const hasDoneSet = e => (e?.sets || []).some(s => doneUnits(s) > 0)
const startHour = w => {
  const ts = typeof w?.start === 'number' ? w.start : Number.isFinite(Date.parse(w?.start)) ? Date.parse(w.start) : null
  return ts == null ? null : new Date(ts).getHours()
}

/** The number each family counts: { workouts, streak, prs, level, sets, variety, early, late }. */
export function achievementValues(S, now = new Date()) {
  const workouts = (Array.isArray(S?.workouts) ? S.workouts : []).filter(w => workoutDay(w) && (w.entries || []).some(hasDoneSet))
  const streak = streakInfo(S, now)
  const exercises = new Set()
  let prs = 0, sets = 0, early = 0, late = 0
  for (const w of workouts) {
    prs += Array.isArray(w.prs) ? new Set(w.prs).size : 0
    sets += workSetsDone(w)
    for (const e of w.entries) if (e?.id != null && hasDoneSet(e)) exercises.add(e.id)
    const h = startHour(w)
    if (h != null && h < EARLY_BEFORE_HOUR) early++
    if (h != null && h >= LATE_FROM_HOUR) late++
  }
  return {
    workouts: workouts.length, streak: streak.best, prs, sets, variety: exercises.size, early, late,
    level: levelInfo(totalXP(S, now, streak)).level,
  }
}

/**
 * Every family with where it stands:
 *   { id, icon, name, hint, tiers, value, unlocked, reached, next, pct }
 * `unlocked` is how many tiers are reached, `reached` the highest of them (null before the
 * first), `next` the one being worked towards (null once all are reached) and `pct` (0–1) the
 * way from the reached tier to the next.
 */
export function achievements(S, now = new Date()) {
  const values = achievementValues(S, now)
  return FAMILIES.map(f => {
    const value = values[f.id] || 0
    const unlocked = f.tiers.filter(tier => value >= tier).length
    const reached = unlocked ? f.tiers[unlocked - 1] : null
    const next = unlocked < f.tiers.length ? f.tiers[unlocked] : null
    const from = reached || 0
    return { ...f, value, unlocked, reached, next, pct: next == null ? 1 : Math.min(1, Math.max(0, (value - from) / (next - from))) }
  })
}

/** { unlocked, total } across all families. */
export function achievementCount(list) {
  return { unlocked: list.reduce((n, a) => n + a.unlocked, 0), total: list.reduce((n, a) => n + a.tiers.length, 0) }
}

const sameWorkout = (a, b) => a === b || (a?.id != null && a.id === b?.id)

/**
 * The badges a just-finished workout unlocked: [{ id, icon, name, tier }], one per family (its
 * highest new tier — an import-sized jump is one line, not five). `S` must already contain `w`.
 */
export function achievementsUnlockedBy(S, w, now = new Date()) {
  const without = { ...S, workouts: (S?.workouts || []).filter(x => !sameWorkout(x, w)) }
  const before = new Map(achievements(without, now).map(a => [a.id, a.unlocked]))
  return achievements(S, now)
    .filter(a => a.unlocked > (before.get(a.id) || 0))
    .map(a => ({ id: a.id, icon: a.icon, name: a.name, tier: a.reached }))
}
