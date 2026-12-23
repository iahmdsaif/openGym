/* Friends: what a profile may publish and what the others get to see (social.js). Pure. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanCard, cleanEvents, publish, unpublish, listing, prRecipients, EVENT_MAX, PR_PUSH_WINDOW_MS } from '../social.js';
import { friendPrPush } from '../push-messages.js';

const NOW = 1_800_000_000_000;
const users = [{ id: 'a', name: 'Ann' }, { id: 'b', name: 'Bo' }, { id: 'c', name: 'Cy' }, { id: 'd', name: 'Dee', disabled: true }];
const card = { level: 7, xp: 3210, streak: 5, best: 9, freezes: 1, weekCount: 2, weekGoal: 3, weekXp: 640, weekEnd: NOW + 86400000, workouts: 41 };
const pr = (id, t = NOW - 1000) => ({ id, t, kind: 'pr', ex: '0025', exName: 'Barbell Bench Press', w: 82.5, unit: 'kg' });
const wk = (id, t = NOW - 2000) => ({ id, t, kind: 'workout', name: 'Push', sets: 14, xp: 290, prs: 1 });

test('a card is numbers within range and nothing else', () => {
  assert.deepEqual(cleanCard(card), card);
  assert.deepEqual(cleanCard({ ...card, bodyweight: 78.4, media: ['x'], note: 'secret', level: 1e9, xp: -5, weekGoal: 0, freezes: 'x' }),
    { ...card, level: 999, xp: 0, weekGoal: 1, freezes: 0 });
  for (const bad of [null, 'x', [], 7]) assert.deepEqual(cleanCard(bad), { level: 1, xp: 0, streak: 0, best: 0, freezes: 0, weekCount: 0, weekGoal: 1, weekXp: 0, weekEnd: 0, workouts: 0 });
});

test('events keep known kinds and fields, newest first, capped, without duplicates or the future', () => {
  const out = cleanEvents([
    wk('w1', NOW - 5000), pr('p1', NOW - 1000), pr('p1', NOW - 500),
    { id: 'x', t: NOW, kind: 'weighin', w: 78 }, { ...wk('w2'), note: 'private', bodyweight: 78, media: [{ hash: 'h' }] },
    { id: 'late', t: NOW + 3 * 86400000, kind: 'workout' }, null, 'junk', { kind: 'pr', t: NOW },
  ], NOW);
  assert.deepEqual(out.map(e => e.id), ['p1', 'w2', 'w1']);
  assert.deepEqual(Object.keys(out[1]).sort(), ['id', 'kind', 'name', 'prs', 'sets', 't', 'xp']);
  assert.deepEqual(Object.keys(out[0]).sort(), ['ex', 'exName', 'id', 'kind', 't', 'unit', 'w']);
  assert.equal(cleanEvents(Array.from({ length: 80 }, (_, i) => wk('w' + i, NOW - i)), NOW).length, EVENT_MAX);
  assert.deepEqual(cleanEvents('nope', NOW), []);
  // Control characters out of names, lengths bounded, odd units read as kg.
  const [e] = cleanEvents([{ ...pr('p'), exName: 'Bench\n\u0000Press' + 'x'.repeat(200), unit: 'stone', w: 'heavy' }], NOW);
  assert.equal(e.exName.length, 80); assert.ok(!/[\n\u0000]/.test(e.exName)); assert.equal(e.unit, 'kg'); assert.equal(e.w, 0);
});

test('the first publish announces nothing; after that a new, recent PR is announced once', () => {
  const store = {};
  assert.deepEqual(publish(store, 'a', { card, events: [wk('w1'), pr('p1')] }, NOW), []);
  assert.deepEqual(store.a.card, card);
  assert.equal(store.a.notify, true);
  assert.deepEqual(publish(store, 'a', { card, events: [wk('w1'), pr('p1')] }, NOW + 1), [], 'the same events again');
  const fresh = publish(store, 'a', { card, events: [wk('w2', NOW + 5), pr('p2', NOW + 5), pr('p1')] }, NOW + 10);
  assert.deepEqual(fresh.map(e => e.id), ['p2']);
  assert.deepEqual(publish(store, 'a', { card, events: [pr('p2', NOW + 5)] }, NOW + 20), [], 'announced already');
  // A PR that only now arrives but is old (a backfilled workout, a phone that was offline for a day).
  assert.deepEqual(publish(store, 'a', { card, events: [pr('old', NOW - PR_PUSH_WINDOW_MS - 1000)] }, NOW + 30), []);
  // …and is not announced later either, once seen.
  assert.ok(store.a.seen.includes('old'));
});

test('events are replaced by each publish, so a deleted workout leaves the feed', () => {
  const store = {};
  publish(store, 'a', { card, events: [wk('w1'), wk('w2')] }, NOW);
  publish(store, 'a', { card, events: [wk('w2')] }, NOW + 1);
  assert.deepEqual(store.a.events.map(e => e.id), ['w2']);
});

test('you see the others only while you share, and never a disabled or a silent profile', () => {
  const store = {};
  publish(store, 'a', { card, events: [wk('w1', NOW - 10)] }, NOW);
  publish(store, 'b', { card: { ...card, level: 3 }, events: [pr('p9', NOW - 5)] }, NOW);
  publish(store, 'd', { card, events: [wk('wd')] }, NOW);
  assert.deepEqual(listing(store, users, 'c'), { sharing: false, others: 2, people: [], feed: [] });
  const seen = listing(store, users, 'a');
  assert.equal(seen.sharing, true);
  assert.equal(seen.others, 1);
  assert.deepEqual(seen.people.map(p => [p.name, p.me, p.card.level]), [['Ann', true, 7], ['Bo', false, 3]]);
  assert.deepEqual(seen.feed.map(e => [e.who, e.id, e.me]), [['Bo', 'p9', false], ['Ann', 'w1', true]]);
  assert.equal(seen.feed[1].name, 'Push', 'a workout keeps its own name next to whose it is');
  // Nothing identifies an account beyond its display name.
  assert.ok(!JSON.stringify(seen).includes('"uid"') && !('id' in seen.people[0]));
  assert.equal(unpublish(store, 'a'), true);
  assert.equal(unpublish(store, 'a'), false);
  assert.equal(listing(store, users, 'a').sharing, false);
  assert.deepEqual(listing(store, users, 'b').people.map(p => p.name), ['Bo']);
});

test('a PR goes to the others who share and have not opted out', () => {
  const store = {};
  publish(store, 'a', { card }, NOW); publish(store, 'b', { card, notify: false }, NOW); publish(store, 'c', { card }, NOW); publish(store, 'd', { card }, NOW);
  assert.deepEqual(prRecipients(store, users, 'a'), ['c']);
  assert.deepEqual(prRecipients(store, users, 'b'), ['a', 'c']);
});

test('the push names the person and the lift, in the reader\'s language where there is copy', () => {
  assert.deepEqual(friendPrPush('en', 'Ann', pr('p')), { title: 'Ann hit a new PR 🏆', body: 'Barbell Bench Press · 82.5 kg', tag: 'friend-pr-Ann' });
  assert.equal(friendPrPush('pt-BR', 'Ann', pr('p')).title, 'Ann bateu um novo recorde 🏆');
  assert.equal(friendPrPush('xx', 'Ann', { exName: 'Pull Up', w: 0, unit: 'kg' }).body, 'Pull Up');
});
