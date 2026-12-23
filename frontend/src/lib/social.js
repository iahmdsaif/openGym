// Friends: what this profile publishes about itself, and how the others' cards are read.
//
// Sharing is opt-in (S.share). When it is on, the app publishes a card — level, XP, streak, this
// week — and its recent events, a finished workout or a PR, to the server it is signed in to
// (api/social.js), which relays them to the other profiles that share too. Both are built here,
// from the workout history, by the same helpers Home and Stats use (lib/gamify.js). They are
// deliberately small: nothing in them is body weight, a photo or video, a note or a routine.
//
// A card is as old as its owner's last visit, so the reader ages it (liveCard): this week's
// figures end with the owner's week, and a streak that can no longer be standing reads as 0.
import { workoutDay, workSetsDone, bestWeightForEntry } from './history.js'
import { isoOf, weekKey, weekStartOf, capWords } from './format.js'
import { streakInfo, totalXP, levelInfo, workoutXP, tierOf } from './gamify.js'
import { EXIDX } from './exercises.js'

export const EVENT_DAYS = 14          // how far back published events go
export const EVENT_WORKOUTS = 12      // … and at most this many workouts of them
const DAY = 86400000

export const sharingOn = S => S?.share === true && S?.gamify !== false

const noonOf = iso => new Date(iso + 'T12:00:00')
/** When the current week ends: the first instant of the next one, in ms. */
export function weekEndOf(S, now = new Date()) {
  const start = noonOf(weekKey(isoOf(now instanceof Date ? now : new Date(now)), weekStartOf(S)))
  start.setDate(start.getDate() + 7)
  start.setHours(0, 0, 0, 0)
  return +start
}

/** The card this profile shows of itself. Numbers only. */
export function buildCard(S, now = new Date()) {
  const ws = weekStartOf(S)
  const streak = streakInfo(S, now)
  const curKey = weekKey(isoOf(now instanceof Date ? now : new Date(now)), ws)
  const entering = streak.entering.get(curKey) || 0
  let weekXp = 0
  for (const w of S?.workouts || []) {
    const day = workoutDay(w)
    if (day && weekKey(day, ws) === curKey) weekXp += workoutXP(w, entering).total
  }
  const level = levelInfo(totalXP(S, now, streak))
  return {
    level: level.level, xp: level.xp,
    streak: streak.current, best: streak.best, freezes: streak.freezes,
    weekCount: streak.thisWeek, weekGoal: streak.goal, weekXp,
    weekEnd: weekEndOf(S, now),
    workouts: (S?.workouts || []).length,
  }
}

const timeOf = w => {
  for (const v of [w?.end, w?.start]) {
    const n = typeof v === 'number' ? v : Date.parse(v)
    if (Number.isFinite(n) && n > 0) return n
  }
  const day = workoutDay(w)
  return day ? +noonOf(day) : 0
}

/**
 * The recent events: one per finished workout of the last EVENT_DAYS days, and one per PR in it.
 * Ids are stable (the workout's id, plus the exercise for a PR), so publishing again changes
 * nothing and the server announces each PR once. Newest first.
 */
export function buildEvents(S, now = new Date()) {
  const ws = weekStartOf(S)
  const streak = streakInfo(S, now)
  const since = +now - EVENT_DAYS * DAY
  const recent = (S?.workouts || [])
    .filter(w => w?.id != null && workoutDay(w))
    .map(w => ({ w, t: timeOf(w) }))
    .filter(x => x.t >= since && x.t <= +now + DAY)
    .sort((a, b) => b.t - a.t)
    .slice(0, EVENT_WORKOUTS)
  const out = []
  for (const { w, t } of recent) {
    const xp = workoutXP(w, streak.entering.get(weekKey(workoutDay(w), ws)) || 0)
    if (!xp.total) continue                                  // nothing done in it: not news
    const prs = [...new Set(Array.isArray(w.prs) ? w.prs : [])]
    out.push({ id: 'w:' + w.id, t, kind: 'workout', name: String(w.name || '').slice(0, 60), sets: workSetsDone(w), xp: xp.total, prs: prs.length })
    for (const ex of prs) {
      const entry = (w.entries || []).find(e => e?.id === ex)
      out.push({
        id: 'p:' + w.id + ':' + ex, t, kind: 'pr', ex: String(ex),
        exName: capWords(String(EXIDX[ex]?.n || '')).slice(0, 80),   // English; a reader that knows the id shows its own
       
        w: entry ? Number(entry.topW) || bestWeightForEntry(entry) || 0 : 0,
        unit: S?.unit === 'lb' ? 'lb' : 'kg',
      })
    }
  }
  return out
}

/** The body of PUT /api/social/me for this profile as it stands. */
export function publication(S, now = new Date()) {
  return { share: true, notify: S?.shareNotify !== false, card: buildCard(S, now), events: buildEvents(S, now) }
}

/**
 * A card as it reads at `now`. Past the owner's week its weekly figures are over; and once the
 * week after that has ended as well — plus one more per freeze held — the streak cannot still be
 * standing, whatever the card says.
 */
export function liveCard(card, now = Date.now()) {
  const c = { level: 1, xp: 0, streak: 0, best: 0, freezes: 0, weekCount: 0, weekGoal: 1, weekXp: 0, weekEnd: 0, workouts: 0, ...(card || {}) }
  const t = +now
  if (t >= c.weekEnd) { c.weekXp = 0; c.weekCount = 0 }
  if (t >= c.weekEnd + 7 * DAY * (1 + c.freezes)) c.streak = 0
  return { ...c, tier: tierOf(c.level).name }
}

/**
 * The leaderboard: people ranked by this week's XP ('week') or by all of it ('all'). Ties share
 * a rank; within one the higher total, then the name, decides the order.
 */
export function standings(people, mode = 'week', now = Date.now()) {
  const score = c => (mode === 'all' ? c.xp : c.weekXp)
  const rows = (people || []).map(p => ({ name: p.name, me: !!p.me, at: p.at, card: liveCard(p.card, now) }))
    .sort((a, b) => score(b.card) - score(a.card) || b.card.xp - a.card.xp || String(a.name).localeCompare(String(b.name)))
  let rank = 0, last = null
  return rows.map((r, i) => {
    const s = score(r.card)
    if (s !== last) { rank = i + 1; last = s }
    return { ...r, rank, score: s }
  })
}
