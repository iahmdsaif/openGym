/* The friends routes end to end: publish, the reciprocal listing, taking it down, and what an
   admin delete leaves behind. Real server.js in a child. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { boundPort } from './helpers.mjs';

const API = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SECRET = crypto.randomBytes(32).toString('hex');
const session = uid => {
  const payload = `${uid}:${Date.now() + 86400000}:0`;
  return { Cookie: `gymsid=${payload}.${crypto.createHmac('sha256', SECRET).update(payload).digest('base64url')}` };
};
const one = session('u_one'), two = session('u_two'), three = session('u_three');

async function startServer(t) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-social-'));
  fs.writeFileSync(path.join(dataDir, 'secret'), SECRET, { mode: 0o600 });
  const created = new Date().toISOString();
  fs.writeFileSync(path.join(dataDir, 'db.json'), JSON.stringify({
    users: [{ id: 'u_one', name: 'One', created, admin: true }, { id: 'u_two', name: 'Two', created }, { id: 'u_three', name: 'Three', created }],
    creds: [], subs: [], invites: []
  }));
  // A state with things that must never surface: a body weight, a photo, a note.
  fs.writeFileSync(path.join(dataDir, 'state-u_two.json'), JSON.stringify({
    lang: 'en', bodyweight: [{ d: '2026-09-01', w: 91.3 }], workouts: [{ id: 'w', d: '2026-09-01', note: 'knee hurts', media: [{ hash: 'abc' }], entries: [] }], routines: []
  }));
  const child = spawn(process.execPath, ['server.js'], {
    cwd: API, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: '0', DATA_DIR: dataDir, ORIGIN: 'http://localhost:8080', RP_ID: 'localhost' }
  });
  const h = { dataDir, log: '' };
  child.stdout.on('data', d => h.log += d); child.stderr.on('data', d => h.log += d);
  t.after(() => { child.kill('SIGKILL'); fs.rmSync(dataDir, { recursive: true, force: true }); });
  h.api = `http://127.0.0.1:${await boundPort(child, () => h.log)}`;
  return h;
}
const get = (h, hdr) => fetch(`${h.api}/api/social`, { headers: hdr }).then(async r => ({ status: r.status, body: await r.json() }));
const put = (h, hdr, body) => fetch(`${h.api}/api/social/me`, { method: 'PUT', headers: hdr, body: JSON.stringify(body) }).then(async r => ({ status: r.status, body: await r.json() }));
const card = (level, weekXp) => ({ level, xp: level * 500, streak: 3, best: 4, freezes: 0, weekCount: 1, weekGoal: 3, weekXp, weekEnd: Date.now() + 86400000, workouts: 12 });
const event = (id, kind = 'workout') => (kind === 'pr'
  ? { id, t: Date.now() - 1000, kind, ex: '0025', exName: 'Barbell Bench Press', w: 80, unit: 'kg' }
  : { id, t: Date.now() - 2000, kind, name: 'Push', sets: 12, xp: 260, prs: 0 });

test('both routes need a session, and a publish has to say whether it shares', async t => {
  const h = await startServer(t);
  assert.equal((await fetch(`${h.api}/api/social`)).status, 401);
  assert.equal((await fetch(`${h.api}/api/social/me`, { method: 'PUT', body: '{}' })).status, 401);
  assert.equal((await put(h, one, { card: card(2, 10) })).status, 400);
});

test('sharing is reciprocal, carries only what was published, and can be taken down', async t => {
  const h = await startServer(t);
  assert.deepEqual((await get(h, one)).body, { sharing: false, others: 0, people: [], feed: [] });

  assert.deepEqual((await put(h, two, { share: true, card: card(5, 300), events: [event('w1'), event('p1', 'pr')], bodyweight: [{ w: 91.3 }], note: 'knee hurts' })).body,
    { ok: true, sharing: true, announced: 0 });
  // One has not opted in: it learns only that someone shares.
  assert.deepEqual((await get(h, one)).body, { sharing: false, others: 1, people: [], feed: [] });

  await put(h, one, { share: true, card: card(9, 120), events: [event('w9')] });
  const seen = (await get(h, one)).body;
  assert.equal(seen.sharing, true);
  assert.deepEqual(seen.people.map(p => [p.name, p.me, p.card.level, p.card.weekXp]), [['One', true, 9, 120], ['Two', false, 5, 300]]);
  assert.deepEqual(seen.feed.map(e => [e.name, e.kind]).sort(), [['One', 'workout'], ['Two', 'pr'], ['Two', 'workout']]);
  // Nothing of Two's state file, nor of the extra keys it sent, is anywhere in the answer or on disk.
  const stored = fs.readFileSync(path.join(h.dataDir, 'social.json'), 'utf8');
  for (const text of [JSON.stringify(seen), stored]) for (const leak of ['91.3', 'knee', 'abc', 'bodyweight', 'media', 'note']) assert.ok(!text.includes(leak), leak);
  assert.equal(fs.statSync(path.join(h.dataDir, 'social.json')).mode & 0o777, 0o600);

  // A later publish with a new PR is announced; Three does not share and sees nobody.
  assert.equal((await put(h, two, { share: true, card: card(5, 400), events: [event('p2', 'pr'), event('p1', 'pr')] })).body.announced, 1);
  assert.equal((await get(h, three)).body.people.length, 0);

  assert.deepEqual((await put(h, two, { share: false })).body, { ok: true, sharing: false });
  assert.deepEqual((await get(h, one)).body.people.map(p => p.name), ['One']);
  assert.deepEqual((await get(h, one)).body.feed.map(e => e.name), ['One']);
});

test('deleting an account takes what it published with it', async t => {
  const h = await startServer(t);
  await put(h, one, { share: true, card: card(9, 1) });
  await put(h, two, { share: true, card: card(5, 2), events: [event('w1')] });
  const del = await fetch(`${h.api}/api/admin/user/delete`, { method: 'POST', headers: one, body: JSON.stringify({ id: 'u_two' }) });
  assert.equal(del.status, 200);
  assert.deepEqual((await get(h, one)).body.people.map(p => p.name), ['One']);
  assert.ok(!fs.readFileSync(path.join(h.dataDir, 'social.json'), 'utf8').includes('u_two'));
});
