import { describe, expect, it } from 'vitest'
import { sharingOn, weekEndOf, buildCard, buildEvents, publication, liveCard, standings, EVENT_WORKOUTS } from './social.js'
import { gamifySummary } from './gamify.js'
import { isoOf } from './format.js'

const NOW = new Date('2026-07-01T12:00:00')          // Wednesday; week starts Monday 2026-06-29
const DAY = 86400000
const monday = k => { const d = new Date('2026-06-29T12:00:00'); d.setDate(d.getDate() - 7 * k); return isoOf(d) }
let seq = 0
const workout = (d, { sets = 3, prs = [], id, name = 'Push', hour = 10 } = {}) => ({
  id: id || 'w' + (++seq), d, name, prs,
  start: +new Date(`${d}T${String(hour).padStart(2, '0')}:00:00`), end: +new Date(`${d}T${String(hour + 1).padStart(2, '0')}:00:00`),
  note: 'knee felt off', media: [{ hash: 'abc' }],
  entries: [{ id: '0025', topW: 80, note: 'private', sets: Array.from({ length: sets }, () => ({ w: 80, r: 8, done: true })) }],
})
const state = (workouts = [], extra = {}) => ({
  workouts, routines: [], week: {}, dayPlan: {}, weekStart: 1, unit: 'kg',
  bodyweight: [{ d: '2026-06-30', w: 91.3 }], targetW: 85, ...extra,
})

describe('sharingOn', () => {
  it('is off by default, and off with the motivation features off', () => {
    expect(sharingOn({})).toBe(false)
    expect(sharingOn({ share: true })).toBe(true)
    expect(sharingOn({ share: true, gamify: false })).toBe(false)
  })
})

describe('buildCard', () => {
  it('carries the same streak and level Home shows, and this week alone', () => {
    const S = state([workout(monday(2)), workout(monday(1)), workout(monday(0)), workout('2026-06-30')])
    const g = gamifySummary(S, NOW)
    expect(buildCard(S, NOW)).toEqual({
      level: g.level.level, xp: g.xp, streak: 3, best: 3, freezes: 0,
      weekCount: 2, weekGoal: 1, weekXp: 2 * Math.round(130 * 1.1),
      weekEnd: +new Date('2026-07-06T00:00:00'), workouts: 4,
    })
  })
  it('ends the week on Sunday morning when the week starts on Sunday', () => {
    expect(weekEndOf({ weekStart: 0 }, NOW)).toBe(+new Date('2026-07-05T00:00:00'))
    expect(weekEndOf({}, new Date('2026-07-05T23:30:00'))).toBe(+new Date('2026-07-06T00:00:00'))
  })
  it('is all zero at level 1 on an empty history', () => {
    expect(buildCard(state(), NOW)).toMatchObject({ level: 1, xp: 0, streak: 0, weekCount: 0, weekXp: 0, workouts: 0 })
  })
  it('holds numbers only: no body weight, no media, no notes', () => {
    const S = state([workout(monday(0), { prs: ['0025'] })])
    const text = JSON.stringify(publication(S, NOW))
    for (const leak of ['91.3', '85', 'knee', 'private', 'abc', 'bodyweight', 'media', 'note']) expect(text.includes(leak), leak).toBe(false)
    expect(Object.values(buildCard(S, NOW)).every(v => typeof v === 'number')).toBe(true)
  })
})

describe('buildEvents', () => {
  it('lists a recent workout and each PR in it, with stable ids, newest first', () => {
    const S = state([workout(monday(1), { id: 'old' }), workout(monday(0), { id: 'new', sets: 5, prs: ['0025', '0025'], name: 'Push Day' })])
    const ev = buildEvents(S, NOW)
    expect(ev.map(e => e.id)).toEqual(['w:new', 'p:new:0025', 'w:old'])
    expect(ev[0]).toEqual({ id: 'w:new', t: +new Date('2026-06-29T11:00:00'), kind: 'workout', name: 'Push Day', sets: 5, xp: Math.round(200 * 1.05), prs: 1 })
    expect(ev[1]).toMatchObject({ kind: 'pr', ex: '0025', w: 80, unit: 'kg' })
    expect(ev[1].exName).toMatch(/^[A-Z]/)
    expect(buildEvents(S, NOW)).toEqual(ev)
  })
  it('leaves out what is older than two weeks, undone, or without an id; and caps the count', () => {
    const empty = { id: 'e', d: monday(0), start: +NOW - DAY, entries: [] }
    const anon = { ...workout(monday(0)), id: undefined }
    expect(buildEvents(state([workout(monday(3), { id: 'ancient' }), empty, anon]), NOW)).toEqual([])
    const many = Array.from({ length: 20 }, (_, i) => workout(monday(0), { id: 'm' + i, hour: 1 + i }))
    expect(buildEvents(state(many), NOW).filter(e => e.kind === 'workout')).toHaveLength(EVENT_WORKOUTS)
  })
  it('reports lb in a lb profile and an unknown exercise without a name', () => {
    const w = workout(monday(0), { prs: ['custom1'] })
    w.entries = [{ id: 'custom1', sets: [{ w: 100, r: 5, done: true }] }]
    expect(buildEvents(state([w], { unit: 'lb' }), NOW).find(e => e.kind === 'pr')).toMatchObject({ exName: '', w: 100, unit: 'lb' })
  })
  it('publication carries the notify choice', () => {
    expect(publication(state(), NOW)).toMatchObject({ share: true, notify: true, events: [] })
    expect(publication(state([], { shareNotify: false }), NOW).notify).toBe(false)
  })
})

describe('liveCard', () => {
  const card = { level: 12, xp: 9000, streak: 6, best: 8, freezes: 1, weekCount: 2, weekGoal: 3, weekXp: 500, weekEnd: +new Date('2026-07-06T00:00:00'), workouts: 70 }
  it('is the card as published inside its week, with the tier named', () => {
    expect(liveCard(card, NOW)).toEqual({ ...card, tier: 'Athlete' })
  })
  it('drops the weekly figures once that week is over, and keeps the streak while it can stand', () => {
    const next = liveCard(card, +new Date('2026-07-08T12:00:00'))
    expect(next).toMatchObject({ weekXp: 0, weekCount: 0, streak: 6 })
    // One freeze covers one missed week: still standing in the third week, gone in the fourth.
    expect(liveCard(card, +new Date('2026-07-19T12:00:00')).streak).toBe(6)
    expect(liveCard(card, +new Date('2026-07-20T12:00:00')).streak).toBe(0)
    expect(liveCard({ ...card, freezes: 0 }, +new Date('2026-07-13T12:00:00')).streak).toBe(0)
  })
  it('reads a missing card as a fresh profile', () => {
    expect(liveCard(null, NOW)).toMatchObject({ level: 1, xp: 0, streak: 0, tier: 'Rookie' })
  })
})

describe('standings', () => {
  const end = +new Date('2026-07-06T00:00:00')
  const person = (name, weekXp, xp, extra = {}) => ({ name, at: +NOW, card: { level: 3, xp, streak: 1, weekXp, weekEnd: end, ...extra }, ...(name === 'Me' ? { me: true } : {}) })
  const people = [person('Ann', 300, 5000), person('Me', 450, 900), person('Bo', 300, 7000), person('Cy', 0, 20000, { weekEnd: end - 7 * DAY, weekXp: 999 })]
  it('ranks by this week, ties sharing a rank and ordered by total', () => {
    expect(standings(people, 'week', NOW).map(r => [r.rank, r.name, r.score])).toEqual([[1, 'Me', 450], [2, 'Bo', 300], [2, 'Ann', 300], [4, 'Cy', 0]])
    expect(standings(people, 'week', NOW)[0].me).toBe(true)
  })
  it('ranks by all-time XP in the other mode', () => {
    expect(standings(people, 'all', NOW).map(r => r.name)).toEqual(['Cy', 'Bo', 'Ann', 'Me'])
  })
  it('is empty for nobody', () => {
    expect(standings(undefined)).toEqual([])
  })
})
