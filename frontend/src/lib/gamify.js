// Motivation features ("gamification"): the weekly-goal streak with freezes, XP and levels.
//
// Everything here is DERIVED from the workout history and the weekly plan — nothing is stored.
// That is the point: a sync from another device, an edited or deleted workout, or a Hevy/Strong
// import all change the history, and the streak, XP and level simply follow. The only things the
// store keeps are the on/off switch (`S.gamify`) and what has already been celebrated
// (`S.celebrated`, see celebrationsDue) so a level-up or a streak tick is shown once.
//
// Pure functions over the state object; every one takes `now` so a test can pin the calendar.
import { effectiveRoutineIds, workoutDay, doneUnits, workSetsDone } from './history.js'
import { isoOf, weekKey, weekStartOf } from './format.js'

// ------------------------------------------------------------------ tuning --
export const FREEZE_EVERY = 4      // one freeze per this many goal-hit weeks in a row
export const FREEZE_MAX = 2        // held at most
export const XP_WORKOUT = 100
export const XP_SET = 10           // per completed work set; warm-ups earn nothing
export const XP_PR = 50            // per PR recorded on the workout
// The streak multiplier: +5 % per streak week standing when the week began, capped at +25 %.
// Deliberately modest — showing up is worth more than having shown up.
export const STREAK_BONUS_STEP = 0.05
export const STREAK_BONUS_CAP = 5

// Named tiers, by the level they begin at. Translated where they are shown (t(tier.name)).
export const TIERS = [
  { from: 1, name: 'Rookie' },
  { from: 5, name: 'Regular' },
  { from: 10, name: 'Athlete' },
  { from: 15, name: 'Contender' },
  { from: 20, name: 'Warrior' },
  { from: 30, name: 'Champion' },
  { from: 40, name: 'Titan' },
  { from: 50, name: 'Legend' },
]

export const gamifyOn = S => S?.gamify !== false

// ------------------------------------------------------------------- dates --
const noon = iso => new Date(iso + 'T12:00:00')
const addDays = (iso, n) => { const d = noon(iso); d.setDate(d.getDate() + n); return isoOf(d) }
const todayOf = now => isoOf(now instanceof Date ? now : new Date(now))
const workoutsOf = S => (Array.isArray(S?.workouts) ? S.workouts : [])

/**
 * How many workouts a week has to hold to count: the days the weekly plan schedules (a combined
 * day is one, the way Home counts "2 / 3 this week"), or 1 when no plan is set.
 * The goal is the plan as it stands today, applied to every week — it is not stored per week.
 */
export function weeklyGoal(S) {
  const live = new Set((S?.routines || []).map(r => r.id))
  const days = Object.values(S?.week || {}).filter(ids => [].concat(ids || []).some(id => live.has(id))).length
  return days || 1
}

// ------------------------------------------------------------------ streak --
/**
 * The weekly-goal streak.
 *
 *  - A week in which the goal is met adds one. Rest days never matter: only the week's total does.
 *  - The current week never breaks the streak; it adds its one the moment the goal is met.
 *  - A freeze is earned for every FREEZE_EVERY goal-hit weeks in a row, FREEZE_MAX held at most.
 *  - A missed week spends a freeze if one is held: the streak survives but does not grow.
 *    Without one the streak is back to 0.
 *
 * History starts at the week of the first workout. Returns
 *   { goal, current, best, freezes, thisWeek, goalMet, weeks, entering }
 * where `weeks` is every week oldest first as { key, count, status } with status
 * 'hit' | 'frozen' | 'miss' | 'open' (the current week, goal not met yet), and `entering` maps a
 * week key to the streak that stood when that week began (what the XP multiplier reads).
 */
export function streakInfo(S, now = new Date()) {
  const ws = weekStartOf(S)
  const goal = weeklyGoal(S)
  const curKey = weekKey(todayOf(now), ws)
  const counts = new Map()
  let first = null
  for (const w of workoutsOf(S)) {
    const day = workoutDay(w)
    if (!day) continue
    const key = weekKey(day, ws)
    if (key > curKey) continue            // a workout dated in a future week is not history yet
    counts.set(key, (counts.get(key) || 0) + 1)
    if (!first || key < first) first = key
  }
  const out = { goal, current: 0, best: 0, freezes: 0, thisWeek: counts.get(curKey) || 0, goalMet: false, weeks: [], entering: new Map() }
  if (!first) return out
  let streak = 0, run = 0, freezes = 0, best = 0
  for (let key = first; key <= curKey; key = addDays(key, 7)) {
    const count = counts.get(key) || 0
    out.entering.set(key, streak)
    let status
    if (count >= goal) {
      streak++; run++
      if (run % FREEZE_EVERY === 0) freezes = Math.min(FREEZE_MAX, freezes + 1)
      status = 'hit'
    } else if (key === curKey) {
      status = 'open'
    } else if (freezes > 0 && streak > 0) {
      freezes--; run = 0
      status = 'frozen'
    } else {
      streak = 0; run = 0
      status = 'miss'
    }
    if (streak > best) best = streak
    out.weeks.push({ key, count, status })
  }
  out.current = streak
  out.best = best
  out.freezes = freezes
  out.goalMet = out.thisWeek >= goal
  return out
}

/**
 * The seven days of the current week, in the user's week order, for the row of dots:
 *   { iso, wd, state: 'trained' | 'planned' | 'rest', today, past }
 * 'trained' wins over the plan; a planned day that went by untrained stays 'planned' with
 * `past: true`, so the row can show it hollow without calling it a failure.
 */
export function weekDots(S, now = new Date()) {
  const today = todayOf(now)
  const start = weekKey(today, weekStartOf(S))
  const trained = new Set(workoutsOf(S).map(workoutDay))
  return Array.from({ length: 7 }, (_, i) => {
    const iso = addDays(start, i)
    const planned = effectiveRoutineIds({ dayPlan: {}, week: {}, routines: [], ...S }, iso).length > 0
    return {
      iso, wd: noon(iso).getDay(),
      state: trained.has(iso) ? 'trained' : planned ? 'planned' : 'rest',
      today: iso === today, past: iso < today,
    }
  })
}

// ---------------------------------------------------------------------- XP --
export const streakMultiplier = streak => 1 + STREAK_BONUS_STEP * Math.min(STREAK_BONUS_CAP, Math.max(0, streak || 0))

/**
 * What one workout is worth: { workout, sets, prs, bonus, total }.
 * Showing up, completed work sets and PRs — never volume, so a heavier lifter does not out-earn
 * a lighter one for the same work. A workout with no completed set at all earns nothing.
 * `streak` is the streak standing when the workout's week began.
 */
export function workoutXP(w, streak = 0) {
  const none = { workout: 0, sets: 0, prs: 0, bonus: 0, total: 0 }
  const anyDone = (w?.entries || []).some(e => (e?.sets || []).some(s => doneUnits(s) > 0))
  if (!anyDone) return none
  const sets = workSetsDone(w) * XP_SET
  const prs = (Array.isArray(w.prs) ? new Set(w.prs).size : 0) * XP_PR
  const base = XP_WORKOUT + sets + prs
  const total = Math.round(base * streakMultiplier(streak))
  return { workout: XP_WORKOUT, sets, prs, bonus: total - base, total }
}

export function totalXP(S, now = new Date(), streak = streakInfo(S, now)) {
  const ws = weekStartOf(S)
  let xp = 0
  for (const w of workoutsOf(S)) {
    const day = workoutDay(w)
    xp += workoutXP(w, day ? streak.entering.get(weekKey(day, ws)) || 0 : 0).total
  }
  return xp
}

// ------------------------------------------------------------------ levels --
// A steepening curve: level n → n+1 costs 200 + 100·n XP (300, 400, 500, …), so the first levels
// come within a workout or two and level 30 is most of a year of three full sessions a week.
export const xpForLevel = level => { const n = Math.max(1, Math.floor(level)) - 1; return 200 * n + 50 * n * (n + 1) }
export const tierOf = level => TIERS.reduce((best, tier) => (level >= tier.from ? tier : best), TIERS[0])

/** { level, tier, xp, into, need, pct, toNext } for a total XP. `pct` is 0–1 towards the next level. */
export function levelInfo(xp) {
  const total = Math.max(0, Math.floor(xp || 0))
  // Inverse of xpForLevel, then nudged: float error must not leave us a level off at a boundary.
  let level = Math.max(1, Math.floor((-150 + Math.sqrt(150 * 150 + 200 * total)) / 100) + 1)
  while (xpForLevel(level + 1) <= total) level++
  while (level > 1 && xpForLevel(level) > total) level--
  const floor = xpForLevel(level), need = xpForLevel(level + 1) - floor, into = total - floor
  return { level, tier: tierOf(level).name, xp: total, into, need, pct: into / need, toNext: need - into }
}

// ----------------------------------------------------------------- summary --
/** Everything Home and Stats show, in one pass. */
export function gamifySummary(S, now = new Date()) {
  const streak = streakInfo(S, now)
  const xp = totalXP(S, now, streak)
  return { streak, xp, level: levelInfo(xp), dots: weekDots(S, now) }
}

const sameWorkout = (a, b) => a === b || (a?.id != null && a.id === b?.id)

/**
 * What a just-finished workout earned, for the finish screen: the state with the workout held
 * against the same state without it. `S` must already contain `w`.
 *
 *   { xp, parts, before, after, levelUp, streakBefore, streakAfter, streakGrew, goalMet,
 *     freezeEarned, freezes, week }
 *
 * `xp` is the change in total XP (normally the workout's own, but a workout logged into the past
 * can move the streak and so the multiplier of later ones); `parts` is the workout's own
 * breakdown. `goalMet` is true only when this workout is the one that met its week's goal.
 */
export function workoutReward(S, w, now = new Date()) {
  const ws = weekStartOf(S)
  const without = { ...S, workouts: workoutsOf(S).filter(x => !sameWorkout(x, w)) }
  const sBefore = streakInfo(without, now), sAfter = streakInfo(S, now)
  const before = levelInfo(totalXP(without, now, sBefore)), after = levelInfo(totalXP(S, now, sAfter))
  const day = workoutDay(w)
  const week = day ? weekKey(day, ws) : null
  const statusOf = (info, key) => info.weeks.find(x => x.key === key)?.status
  return {
    xp: Math.max(0, after.xp - before.xp),
    parts: workoutXP(w, week ? sAfter.entering.get(week) || 0 : 0),
    before, after,
    levelUp: after.level > before.level,
    streakBefore: sBefore.current, streakAfter: sAfter.current,
    streakGrew: sAfter.current > sBefore.current,
    goalMet: !!week && statusOf(sAfter, week) === 'hit' && statusOf(sBefore, week) !== 'hit',
    freezeEarned: sAfter.freezes > sBefore.freezes,
    freezes: sAfter.freezes,
    week,
  }
}

// ------------------------------------------------------------ celebrations --
// What the store remembers so a celebration fires once: the highest level ever celebrated and
// the latest week whose streak tick was shown. Deleting a workout and logging it again, or the
// same finish arriving from another device, then celebrates nothing twice.
export const CELEBRATED_DEFAULT = { level: 0, week: '' }
const celebratedOf = S => ({ ...CELEBRATED_DEFAULT, ...(S?.celebrated && typeof S.celebrated === 'object' ? S.celebrated : {}) })

/** Which of a reward's moments are still owed: { levelUp, streak }. */
export function celebrationsDue(S, reward) {
  const seen = celebratedOf(S)
  return {
    levelUp: !!reward?.levelUp && reward.after.level > (Number(seen.level) || 0),
    streak: !!reward?.streakGrew && !!reward.week && reward.week > String(seen.week || ''),
  }
}

/** The `celebrated` record after `reward` was shown. Only ever moves forward. */
export function markCelebrated(S, reward) {
  const seen = celebratedOf(S)
  return {
    level: Math.max(Number(seen.level) || 0, reward?.after?.level || 0),
    week: reward?.streakGrew && reward.week && reward.week > String(seen.week || '') ? reward.week : String(seen.week || ''),
  }
}

/** Two copies of `celebrated` (a sync): the further-along value of each. */
export function mergeCelebrated(a, b) {
  const x = celebratedOf({ celebrated: a }), y = celebratedOf({ celebrated: b })
  return { level: Math.max(Number(x.level) || 0, Number(y.level) || 0), week: String(x.week) > String(y.week) ? String(x.week) : String(y.week) }
}
