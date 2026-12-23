// @vitest-environment happy-dom
// Friends: nothing is shared until it is switched on; then the leaderboard and the feed.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { useStore } from '../store/useStore.js'
import Friends from './Friends.jsx'
import SocialSync from '../components/SocialSync.jsx'
import { loadSocial, publishSocial, unpublishSocial } from '../lib/social-api.js'

vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))
vi.mock('../lib/social-api.js', () => ({ loadSocial: vi.fn(), publishSocial: vi.fn(), unpublishSocial: vi.fn() }))

const END = Date.now() + 3 * 86400000
const T1 = Date.now() - 700000
const card = (level, weekXp, xp, extra = {}) => ({ level, xp, streak: 4, best: 6, freezes: 0, weekCount: 2, weekGoal: 3, weekXp, weekEnd: END, workouts: 30, ...extra })
const listing = {
  sharing: true, others: 2,
  people: [{ name: 'Ahmed', me: true, at: Date.now(), card: card(6, 300, 2500) }, { name: 'Sara', at: Date.now(), card: card(9, 520, 4100) }, { name: 'Omar', at: Date.now(), card: card(12, 0, 9000, { weekEnd: Date.now() - 86400000, weekXp: 700 }) }],
  feed: [
    { id: 'p:1:0025', t: T1, kind: 'pr', ex: '0025', exName: 'Barbell Bench Press', w: 82.5, unit: 'kg', who: 'Sara' },
    { id: 'w:1', t: T1, kind: 'workout', name: 'Push Day', sets: 14, xp: 290, prs: 1, who: 'Sara' },
    { id: 'p:2:custom', t: Date.now() - 900000, kind: 'pr', ex: 'mine', exName: 'Garage Sled Push', w: 0, unit: 'kg', who: 'Omar' },
  ],
}

let host, root
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve() })
const mount = async el => { await act(async () => { root.render(el) }); await flush() }
const setS = (over = {}, user = { id: 'u1', name: 'Ahmed' }) => useStore.setState(s => ({ S: { ...s.S, workouts: [], routines: [], week: {}, dayPlan: {}, gamify: true, share: false, shareNotify: true, unit: 'kg', ...over }, user }))
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  for (const f of [loadSocial, publishSocial, unpublishSocial]) f.mockReset()
  publishSocial.mockResolvedValue({ ok: true }); unpublishSocial.mockResolvedValue({ ok: true })
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove(); vi.useRealTimers() })
const button = text => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === text)

describe('Friends', () => {
  it('before opting in says what is shared and what never is, and shows nobody', async () => {
    loadSocial.mockResolvedValue({ sharing: false, others: 2, people: [], feed: [] })
    setS(); await mount(<Friends />)
    expect(host.textContent).toContain('Never shared: body weight, photos, videos, notes and your routines.')
    expect(host.textContent).toContain('2 people are sharing already.')
    expect(host.querySelector('.board')).toBeNull()
    expect(publishSocial).not.toHaveBeenCalled()
  })

  it('switching it on publishes first, then loads the list with you in it', async () => {
    loadSocial.mockResolvedValueOnce({ sharing: false, others: 2, people: [], feed: [] }).mockResolvedValue(listing)
    setS(); await mount(<Friends />)
    await act(async () => { button('Start sharing').click() }); await flush()
    expect(publishSocial).toHaveBeenCalledTimes(1)
    expect(useStore.getState().S.share).toBe(true)
    const rows = [...host.querySelectorAll('.board-row')]
    // This week: Sara 520, Ahmed 300, and Omar's week is over, so his 700 no longer counts.
    expect(rows.map(r => r.querySelector('.board-name').textContent)).toEqual(['Sara', 'AhmedYou', 'Omar'])
    expect(rows.map(r => r.querySelector('.board-xp').textContent)).toEqual(['520XP', '300XP', '0XP'])
    expect(rows[1].classList.contains('me')).toBe(true)
    expect(rows[0].textContent).toContain('Level 9 · Regular')
  })

  it('ranks by all-time XP on the other tab and words the feed', async () => {
    loadSocial.mockResolvedValue(listing)
    setS({ share: true }); await mount(<Friends />)
    await act(async () => { button('All time').click() })
    expect([...host.querySelectorAll('.board-name')].map(e => e.textContent)).toEqual(['Omar', 'Sara', 'AhmedYou'])
    const feed = [...host.querySelectorAll('.feed-row')].map(e => e.textContent)
    // Sara's PR sits under the workout it was made in: one row, not two.
    expect(feed).toHaveLength(2)
    expect(feed[0]).toContain('Sara finished a workout')
    expect(feed[0]).toContain('Push Day · +290 XP')
    expect(feed[0]).toContain('82.5 kg')
    // A PR without its workout stands alone; an exercise this app does not know keeps the name
    // its owner published, and an unloaded lift shows no "0 kg".
    expect(feed[1]).toContain('Omar hit a new PR')
    expect(feed[1]).toContain('Garage Sled Push')
    expect(feed[1]).not.toContain('0 kg')
  })

  it('switching it off takes everything down before the setting changes', async () => {
    loadSocial.mockResolvedValue(listing)
    setS({ share: true }); await mount(<Friends />)
    const sw = [...host.querySelectorAll('[role=switch]')][0]
    await act(async () => { sw.click() }); await flush()
    expect(unpublishSocial).toHaveBeenCalledTimes(1)
    expect(useStore.getState().S.share).toBe(false)
  })

  it('keeps sharing on when the server cannot be reached to take it down', async () => {
    loadSocial.mockResolvedValue(listing); unpublishSocial.mockRejectedValue(new Error('offline'))
    setS({ share: true }); await mount(<Friends />)
    await act(async () => { [...host.querySelectorAll('[role=switch]')][0].click() }); await flush()
    expect(useStore.getState().S.share).toBe(true)
  })

  it('asks for a server when nobody is signed in', async () => {
    setS({}, null); await mount(<Friends />)
    expect(host.textContent).toContain('Friends need a server')
    expect(loadSocial).not.toHaveBeenCalled()
  })
})

describe('SocialSync', () => {
  it('publishes when sharing is on and again only when the card changes; never while off', async () => {
    vi.useFakeTimers()
    setS({ share: false }); await mount(<SocialSync />)
    await act(async () => { vi.advanceTimersByTime(5000) })
    expect(publishSocial).not.toHaveBeenCalled(); expect(unpublishSocial).not.toHaveBeenCalled()
    await act(async () => { useStore.setState(s => ({ S: { ...s.S, share: true } })) })
    await act(async () => { vi.advanceTimersByTime(2000) })
    expect(publishSocial).toHaveBeenCalledTimes(1)
    // A change that does not touch the card (a setting) publishes nothing.
    await act(async () => { useStore.setState(s => ({ S: { ...s.S, restSec: 120 } })) })
    await act(async () => { vi.advanceTimersByTime(2000) })
    expect(publishSocial).toHaveBeenCalledTimes(1)
    const d = new Date(), iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    await act(async () => { useStore.setState(s => ({ S: { ...s.S, workouts: [{ id: 'w1', d: iso, start: Date.now() - 3600000, end: Date.now() - 60000, prs: [], entries: [{ id: '0025', sets: [{ w: 50, r: 8, done: true }] }] }] } })) })
    await act(async () => { vi.advanceTimersByTime(2000) })
    expect(publishSocial).toHaveBeenCalledTimes(2)
    // The motivation features switched off: what was published comes down.
    await act(async () => { useStore.setState(s => ({ S: { ...s.S, gamify: false } })) })
    expect(unpublishSocial).toHaveBeenCalledTimes(1)
  })
})
