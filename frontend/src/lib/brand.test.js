import { describe, it, expect } from 'vitest'
import { brandText, NAME, UPSTREAM_NAME } from './brand.js'

describe('brandText', () => {
  it('leaves the text untouched when the name is upstream’s', () => {
    expect(brandText('Reload openGym', UPSTREAM_NAME)).toBe('Reload openGym')
  })
  it('swaps every mention of the upstream name', () => {
    expect(brandText('openGym: open openGym there', 'Iron')).toBe('Iron: open Iron there')
  })
  it('keeps the Documents/openGym folder name, which is a path and not the brand', () => {
    expect(brandText('Saves a copy to Documents/openGym for openGym', 'Iron')).toBe('Saves a copy to Documents/openGym for Iron')
  })
  it('defaults to the configured name', () => {
    expect(brandText('openGym')).toBe(NAME)
  })
})
