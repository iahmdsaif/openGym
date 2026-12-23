/* Friends (opt-in sharing between the profiles of one instance).
 *
 * A profile that switches sharing on publishes two small things, both computed by its own client
 * from its workout history (frontend/src/lib/social.js): a card — level, XP, streak, this week's
 * progress — and its recent events, a finished workout or a PR. The server keeps exactly that and
 * hands it to the other profiles that share too. It never reads a state file for this, so nothing
 * that was not published can leave a profile: no body weight, no photos or videos, no notes, no
 * routines. Everything is whitelisted and clamped here on the way in, whatever a client sends.
 *
 * Sharing is reciprocal: you see the others only while you share yourself. Switching it off
 * removes what was published.
 *
 * Pure functions over a plain store object { [uid]: { card, events, at, notify, seen } }; the
 * routes in server.js load and save it (data/social.json).
 */
export const EVENT_MAX = 30;              // events kept per profile
export const FEED_MAX = 60;               // events in the combined feed
export const SEEN_MAX = 200;              // PR ids remembered so each is announced once
export const PR_PUSH_WINDOW_MS = 6 * 3600 * 1000;   // a PR older than this is history, not news

const int = (v, max) => { const n = Math.floor(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(0, n)) : 0; };
const str = (v, max) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);

/** The card as stored: numbers only, each within a sane range. */
export function cleanCard(raw) {
  const c = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return {
    level: Math.max(1, int(c.level, 999)),
    xp: int(c.xp, 1e9),
    streak: int(c.streak, 5000),
    best: int(c.best, 5000),
    freezes: int(c.freezes, 9),
    weekCount: int(c.weekCount, 99),
    weekGoal: Math.max(1, int(c.weekGoal, 7)),
    weekXp: int(c.weekXp, 1e7),
    weekEnd: int(c.weekEnd, 1e14),         // ms: when the publisher's current week ends
    workouts: int(c.workouts, 1e6),
  };
}

/** The events as stored: known kinds and fields only, newest first, at most EVENT_MAX. */
export function cleanEvents(raw, now = Date.now()) {
  const out = [];
  const ids = new Set();
  for (const e of Array.isArray(raw) ? raw : []) {
    if (!e || typeof e !== 'object') continue;
    const id = str(e.id, 80);
    const t = int(e.t, 1e14);
    if (!id || ids.has(id) || !t || t > now + 86400000) continue;
    if (e.kind === 'workout') {
      out.push({ id, t, kind: 'workout', name: str(e.name, 60), sets: int(e.sets, 999), xp: int(e.xp, 1e6), prs: int(e.prs, 99) });
    } else if (e.kind === 'pr') {
      const w = Number(e.w);
      out.push({
        id, t, kind: 'pr', ex: str(e.ex, 40), exName: str(e.exName, 80),
        w: Number.isFinite(w) && w > 0 ? Math.min(100000, Math.round(w * 100) / 100) : 0,
        unit: e.unit === 'lb' ? 'lb' : 'kg',
      });
    } else continue;
    ids.add(id);
  }
  return out.sort((a, b) => b.t - a.t).slice(0, EVENT_MAX);
}

/**
 * Store what `uid` published. Returns the PR events to announce to the others: those not
 * announced before and recent enough to be news. The first publish announces nothing — switching
 * sharing on must not send a fortnight of old PRs to everyone's phone.
 */
export function publish(store, uid, body, now = Date.now()) {
  const prev = store[uid];
  const events = cleanEvents(body?.events, now);
  const seen = new Set(Array.isArray(prev?.seen) ? prev.seen : []);
  const prs = events.filter(e => e.kind === 'pr');
  const fresh = prev ? prs.filter(e => !seen.has(e.id) && now - e.t <= PR_PUSH_WINDOW_MS) : [];
  for (const e of prs) seen.add(e.id);
  store[uid] = {
    card: cleanCard(body?.card), events, at: now,
    notify: body?.notify !== false,
    seen: [...seen].slice(-SEEN_MAX),
  };
  return fresh;
}

export function unpublish(store, uid) {
  const had = !!store[uid];
  delete store[uid];
  return had;
}

/** The profiles that share, as `viewer` may see them, and the feed of their events. */
export function listing(store, users, viewerId) {
  const live = users.filter(u => !u.disabled && store[u.id]);
  if (!store[viewerId]) return { sharing: false, others: live.filter(u => u.id !== viewerId).length, people: [], feed: [] };
  const people = live.map(u => ({ name: str(u.name, 60), me: u.id === viewerId, at: store[u.id].at, card: store[u.id].card }));
  const feed = live
    .flatMap(u => store[u.id].events.map(e => ({ ...e, name: str(u.name, 60), me: u.id === viewerId })))
    .sort((a, b) => b.t - a.t).slice(0, FEED_MAX);
  return { sharing: true, others: people.length - 1, people, feed };
}

/** Who gets told about `uid`'s PR: every other sharing profile that has not opted out. */
export function prRecipients(store, users, uid) {
  return users.filter(u => u.id !== uid && !u.disabled && store[u.id] && store[u.id].notify !== false).map(u => u.id);
}
