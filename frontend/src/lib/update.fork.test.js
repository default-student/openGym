// The fork's own releases on top of an upstream version carry a fourth number: 1.4.7.1 is the
// first fork release after upstream 1.4.7 (scripts/fork-release.json, scripts/README.md). The
// update check has to see it as newer than 1.4.7 and older than 1.4.8.
import { describe, expect, it } from 'vitest'
import { compareSemver } from './update.js'
import { latestNoted, takeWhatsNew } from './whats-new.js'

describe('compareSemver with a fork release number', () => {
  it('a fork release is newer than the upstream version it sits on', () => {
    expect(compareSemver('1.4.7.1', '1.4.7')).toBe(1)
    expect(compareSemver('v1.4.7.1', '1.4.7')).toBe(1)
    expect(compareSemver('1.4.7', '1.4.7.1')).toBe(-1)
  })

  it('fork releases order among themselves, by number and not by text', () => {
    expect(compareSemver('1.4.7.2', '1.4.7.1')).toBe(1)
    expect(compareSemver('1.4.7.10', '1.4.7.9')).toBe(1)
    expect(compareSemver('1.4.7.1', '1.4.7.1')).toBe(0)
  })

  it('the next upstream version is newer than any fork release before it', () => {
    expect(compareSemver('1.4.8', '1.4.7.9')).toBe(1)
    expect(compareSemver('1.5.0', '1.4.7.9')).toBe(1)
    expect(compareSemver('1.4.7.9', '1.4.8')).toBe(-1)
  })

  it('three numbers compare as they always did, build metadata still left out', () => {
    expect(compareSemver('1.4.7', '1.4.7')).toBe(0)
    expect(compareSemver('1.4.7+2026-09-18.2', '1.4.7')).toBe(0)
    expect(compareSemver('1.4.7.1+build', '1.4.7')).toBe(1)
  })
})

describe('What’s new on a fork release', () => {
  const store = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) } }

  it('shows the notes of the upstream version it sits on', () => {
    expect(latestNoted('1.4.6.3')).toBe('1.4.6')
  })

  it('a fork release after the same upstream version does not show them again', () => {
    const s = store()
    const S = { workouts: [{}] }
    takeWhatsNew(S, '1.4.6', s)
    expect(takeWhatsNew(S, '1.4.6.1', s)).toBe(false)
    expect(takeWhatsNew(S, '1.4.6.1', s)).toBe(false)
  })
})
