// What the Focus workout screen works out from the session and the history: stand-ins for an
// exercise whose station is taken, whether the set about to be done would be a record, and how
// far along each muscle is. Pure — the view only draws what these return.
import { EXIDX, allExercises, isCardio, beatsWeight } from './exercises.js'
import { musclesOf } from './muscles.js'
import { isWarmupRow } from './workout-model.js'
import { bestSetFor } from './exercise-history.js'

// Equipment found in nearly every gym: an exercise never done before is a safer suggestion on
// one of these than on a machine this gym may not have.
const COMMON_EQ = ['barbell', 'dumbbell', 'cable', 'body weight', 'leverage machine']
const NOISE = ['with', 'full', 'range', 'motion', 'version', 'grip', 'male', 'female', 'standing', 'seated', 'lying']

/**
 * Up to `limit` stand-ins for `exId`: same target muscle, not already in the session.
 * Exercises you have logged before come first (the more often, the higher); after that a
 * different piece of equipment than the one being replaced, since that one is what is taken.
 * The picks are spread over different equipment. Returns [{ ex, times }].
 */
export function swapAlternatives(S, exId, { active = S?.active, limit = 3 } = {}) {
  const cur = EXIDX[exId] || (S?.customEx || []).find(e => e.id === exId)
  if (!cur || isCardio(cur)) return []
  const inSession = new Set((active?.entries || []).map(e => e.id))
  const times = {}
  for (const w of S?.workouts || []) for (const e of w.entries || []) times[e.id] = (times[e.id] || 0) + 1
  const same = e => (cur.tg ? e.tg === cur.tg : e.bp === cur.bp)
  // In one of your routines: your gym has it. Sharing a word of the name ("pulldown", "row",
  // "curl") makes it the same movement on other equipment and not just the same muscle.
  const planned = new Set((S?.routines || []).flatMap(r => (r.ex || []).map(c => c.id)))
  const words = n => String(n || '').toLowerCase().split(/[^a-z]+/).filter(w => w.length > 3 && !NOISE.includes(w))
  const curWords = words(cur.n).filter(w => w !== cur.eq)
  const pool = allExercises(S || {}).filter(e => e.id !== exId && !inSession.has(e.id) && !isCardio(e) && same(e))
    .map(ex => {
      const n = times[ex.id] || 0
      const shared = words(ex.n).filter(w => curWords.includes(w)).length
      const score = (n ? 100 + Math.min(n, 20) : 0) + (planned.has(ex.id) ? 40 : 0) + Math.min(shared, 2) * 12 + (ex.eq !== cur.eq ? 10 : 0)
        + (COMMON_EQ.includes(ex.eq) ? 5 : 0) + (ex.bp === cur.bp ? 3 : 0) - String(ex.n || '').length * .1
      return { ex, times: n, score }
    })
  const out = []
  while (out.length < limit && pool.length) {
    let best = 0
    const val = c => c.score - out.filter(o => o.ex.eq === c.ex.eq).length * 8
    for (let k = 1; k < pool.length; k++) if (val(pool[k]) > val(pool[best])) best = k
    const [pick] = pool.splice(best, 1)
    out.push({ ex: pick.ex, times: pick.times })
  }
  return out
}

/**
 * Would set `i` of the entry, as it is dialled in right now, be the best set ever logged for
 * the exercise? "Best" is the record the app keeps everywhere else: the heaviest weight, and
 * at the same weight the most reps (the lightest help on an assisted machine). Sets already
 * done in this session count as the mark to beat, so the second set at a new weight is not a
 * record again. No history means nothing to beat: null. Returns { best: { w, r } } or null.
 */
export function setRecord(S, entry, i) {
  const set = entry?.sets?.[i]
  if (!set || set.done || isWarmupRow(set) || !(Number(set.r) > 0)) return null
  const past = bestSetFor(S, entry.id, 'reps')
  if (!past) return null
  const better = (a, b) => {
    const aw = Number(a.w) || 0, bw = Number(b.w) || 0
    return aw !== bw ? beatsWeight(entry.id, aw, bw) : (Number(a.r) || 0) > (Number(b.r) || 0)
  }
  let best = past.set
  for (const s of entry.sets) if (s.done && !isWarmupRow(s) && Number(s.r) > 0 && better(s, best)) best = s
  return better(set, best) ? { best: { w: Number(best.w) || 0, r: Number(best.r) || 0 } } : null
}

/**
 * Work sets per muscle in the session: { slug: { done, total } }. A set counts for the muscles
 * its exercise mainly trains, not the ones that only help, so the numbers are whole sets.
 */
export function muscleProgress(active) {
  const out = {}
  for (const e of active?.entries || []) {
    const sets = (e.sets || []).filter(s => !isWarmupRow(s))
    for (const slug of primaryMuscles(e)) {
      const m = out[slug] ||= { done: 0, total: 0 }
      m.total += sets.length
      m.done += sets.filter(s => s.done).length
    }
  }
  return out
}

/** The muscles an entry's exercise mainly trains, hardest first. */
export function primaryMuscles(entry) {
  const m = musclesOf(EXIDX[entry?.id] || entry?.exercise || entry)
  return Object.keys(m).filter(slug => m[slug] >= 1)
}
