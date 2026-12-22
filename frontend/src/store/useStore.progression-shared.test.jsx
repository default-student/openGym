// @vitest-environment happy-dom
// An exercise marked as shared (S.progShared) keeps one progression in every routine, and the
// store does NOT see to that. update() copies nothing: told from the plan before and after alone,
// which slot was edited is a guess, and the guess was wrong in ordinary use (a replaced or merged
// exercise landing above a slot of the shared one, one of two slots of it swapped or removed, a
// snapshot put back), each time overwriting the progression in every routine. Copies are made
// where the source is plain: the exercise sheet on Save and the routine editor's quick add and
// replace (lib/progression-spread.ts). This holds the store to that.
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../lib/api.js', () => ({ api: vi.fn() }))

import { useStore } from './useStore.js'

const BENCH = '0025'
const SQUAT = '0043'
const PLAN = [
  { id: 'a', name: 'Lower A', ex: [{ id: BENCH, sets: 3, mode: 'reps', reps: 12, repsMin: 8, weight: 60, prog: 'double', inc: 2.5 }, { id: SQUAT, sets: 3, mode: 'reps', reps: 5, weight: 100, inc: 5 }] },
  { id: 'b', name: 'Lower B', ex: [{ id: SQUAT, sets: 5, mode: 'reps', reps: 5, weight: 90, inc: 5 }, { id: BENCH, sets: 4, mode: 'reps', reps: 12, repsMin: 8, weight: 70, note: 'pause', prog: 'double', inc: 2.5 }] },
]
const update = fn => useStore.getState().update(fn, false)
const S = () => useStore.getState().S
const slot = (rid, exId) => S().routines.find(r => r.id === rid).ex.find(e => e.id === exId)

describe('update() does not mirror a shared exercise by itself', () => {
  beforeEach(() => {
    useStore.setState(s => ({ S: { ...s.S, unit: 'kg', progDefault: undefined, active: null, workouts: [], progShared: { [BENCH]: true, [SQUAT]: true }, routines: structuredClone(PLAN) } }))
  })

  it('an edited slot stays where it was edited: the other routine is neither written nor stamped', () => {
    update(s => { Object.assign(s.routines[0].ex[0], { prog: 'linear', inc: 5 }); delete s.routines[0].ex[0].repsMin })
    expect(slot('a', BENCH)).toEqual({ id: BENCH, sets: 3, mode: 'reps', reps: 12, weight: 60, prog: 'linear', inc: 5 })
    expect(slot('b', BENCH)).toEqual(PLAN[1].ex[1])
    expect(S().routines[0]._ts).toBeGreaterThan(0)
    expect(S().routines[1]._ts).toBeUndefined()
  })

  it('a slot added to another routine keeps what it was added with', () => {
    update(s => { s.routines.push({ id: 'c', name: 'Push', ex: [{ id: BENCH, sets: 3, mode: 'reps', reps: 10, weight: 40 }] }) })
    expect(slot('c', BENCH)).toEqual({ id: BENCH, sets: 3, mode: 'reps', reps: 10, weight: 40 })
    expect(S().routines.slice(0, 2).map(r => r.ex)).toEqual(PLAN.map(r => r.ex))
  })

  it('an exercise replaced by a shared one above a slot that one already has overwrites nothing', () => {
    // Lower B: the squat on top becomes a bench press with the squat's linear rule, above the
    // bench press already there. Read as "the first bench press was edited", this went to every routine.
    update(s => { s.routines[1].ex[0] = { ...s.routines[1].ex[0], id: BENCH, prog: 'linear' } })
    expect(S().routines[1].ex.map(e => [e.id, e.prog, e.inc])).toEqual([[BENCH, 'linear', 5], [BENCH, 'double', 2.5]])
    expect(slot('a', BENCH)).toEqual(PLAN[0].ex[0])
    expect(S().routines[0]._ts).toBeUndefined()
  })

  it('one of two slots of the exercise removed, or the two swapped, changes no other slot', () => {
    update(s => { s.routines[0].ex.push({ id: BENCH, sets: 1, mode: 'reps', reps: 20, weight: 20, prog: 'linear', inc: 10 }) })
    update(s => { const list = s.routines[0].ex; [list[0], list[2]] = [list[2], list[0]] })
    expect(slot('b', BENCH)).toEqual(PLAN[1].ex[1])
    update(s => { s.routines[0].ex.splice(2, 1) })
    expect(S().routines[0].ex.map(e => [e.id, e.inc])).toEqual([[BENCH, 10], [SQUAT, 5]])
    expect(slot('b', BENCH)).toEqual(PLAN[1].ex[1])
    expect(S().routines[1]._ts).toBeUndefined()
  })

  it('a plan put back as it was earlier is put back as it was', () => {
    const snapshot = structuredClone(S().routines)
    update(s => { s.routines[0].ex[0].inc = 5; s.routines[1].ex[1].inc = 10 })
    update(s => { s.routines = structuredClone(snapshot) })
    expect(S().routines.map(r => r.ex)).toEqual(PLAN.map(r => r.ex))
  })
})
