// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it } from 'vitest'
import Achievements from './Achievements.jsx'
import { achievements, FAMILIES } from '../lib/achievements.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let root, host
afterEach(() => { act(() => root?.unmount()); host?.remove(); root = null; host = null })
const mount = list => {
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  act(() => root.render(<Achievements list={list} />))
}
const NOW = new Date('2026-07-01T12:00:00')
const workout = (i, extra = {}) => ({ id: 'w' + i, d: '2026-06-29', start: +new Date('2026-06-29T06:00:00'), prs: [], entries: [{ id: 'bench', sets: [{ w: 50, r: 8, done: true }] }], ...extra })

it('draws every family, locked ones included, with the tier reached and the way to the next', () => {
  const S = { workouts: Array.from({ length: 12 }, (_, i) => workout(i)), routines: [], week: {}, dayPlan: {} }
  mount(achievements(S, NOW))
  const tiles = [...host.querySelectorAll('.badge')]
  expect(tiles).toHaveLength(FAMILIES.length)
  const tile = name => tiles.find(el => el.querySelector('.badge-name').textContent === name)
  expect(tile('Workouts').querySelector('.badge-tier').textContent).toBe('10')
  expect(tile('Workouts').querySelector('.badge-prog').textContent).toBe('12 / 25')
  expect(tile('Workouts').classList.contains('locked')).toBe(false)
  expect(tile('PRs').classList.contains('locked')).toBe(true)
  expect(tile('PRs').querySelector('.badge-tier').textContent).toBe('—')
  expect(tile('PRs').querySelector('.badge-prog').textContent).toBe('0 / 1')
  // Twelve sessions at 6 am: the name alone does not say what is counted, the tooltip does.
  expect(tile('Early bird').title).toBe('Workouts started before 7 am')
  expect(tile('Early bird').querySelector('.badge-tier').textContent).toBe('10')
  // workouts 1 + 10, early bird 1 + 10
  expect(host.textContent).toContain(`4 of ${FAMILIES.reduce((n, f) => n + f.tiers.length, 0)} unlocked`)
})

it('steps the medal colour up with the tiers and shows a finished family without a target', () => {
  const S = { workouts: Array.from({ length: 50 }, (_, i) => workout(i)), routines: [], week: {}, dayPlan: {} }
  mount(achievements(S, NOW))
  const early = [...host.querySelectorAll('.badge')].find(el => el.querySelector('.badge-name').textContent === 'Early bird')
  expect(early.classList.contains('top')).toBe(true)
  expect(early.querySelector('.badge-prog').textContent).toBe('50')
  expect(early.querySelector('.xpbar-fill').style.width).toBe('100%')
})
