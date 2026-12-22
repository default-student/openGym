// One exercise in several routines: the sheet copies the progression it saves to the other slots
// (discussions #1561, #2019). A copy of the rule and its numbers, nothing else of the slot.
import { describe, expect, it } from 'vitest'
import { spreadProgression, spreadTargets, spreadNames, SPREAD_KEYS } from './progression-spread.ts'
import { policyFor } from './progression.ts'
import { mergeSlotEdit, EDITOR_KEYS } from './slot-edit.ts'

const BENCH = '0025'
const OTHER = '0043'
const routine = (id: string, name: string, ex: Record<string, unknown>[], prog?: string): any => ({ id, name, ex, ...(prog ? { prog } : {}) })

describe('spreadTargets', () => {
  const routines = [
    routine('a', 'Upper A', [{ id: BENCH, sets: 3, reps: 8 }, { id: OTHER, sets: 3, reps: 10 }]),
    routine('b', 'Upper B', [{ id: OTHER, sets: 3, reps: 10 }, { id: BENCH, sets: 4, reps: 6 }]),
    routine('c', 'Push', [{ id: BENCH, sets: 3, reps: 8 }, { id: BENCH, sets: 2, reps: 12 }]),
  ]

  it('finds every slot of the exercise, routine by routine', () => {
    expect(spreadTargets(routines, BENCH, 'reps')).toEqual([
      { rid: 'a', name: 'Upper A', index: 0 },
      { rid: 'b', name: 'Upper B', index: 1 },
      { rid: 'c', name: 'Push', index: 0 },
      { rid: 'c', name: 'Push', index: 1 },
    ])
  })

  it('leaves out the slot being edited', () => {
    expect(spreadTargets(routines, BENCH, 'reps', { rid: 'a', index: 0 }).map(x => x.rid + x.index)).toEqual(['b1', 'c0', 'c1'])
  })

  it('names each routine once', () => {
    expect(spreadNames(spreadTargets(routines, BENCH, 'reps'))).toEqual(['Upper A', 'Upper B', 'Push'])
  })

  it('a routine without a name goes by the word it is given', () => {
    const unnamed = [routine('a', '', [{ id: BENCH, sets: 3, reps: 8 }]), { id: 'b', ex: [{ id: BENCH, sets: 3, reps: 8 }] } as any, routine('c', 'C', [{ id: BENCH, sets: 3, reps: 8 }])]
    expect(spreadNames(spreadTargets(unnamed, BENCH, 'reps'), 'Routine')).toEqual(['Routine', 'C'])
  })

  it('skips a slot planned in another mode or as a pyramid', () => {
    const mixed = [
      routine('a', 'A', [{ id: BENCH, sets: 3, reps: 8 }]),
      routine('b', 'B', [{ id: BENCH, mode: 'time', sets: 3, sec: 30 }]),
      routine('c', 'C', [{ id: BENCH, sets: 3, reps: 8, pyramid: [10, 8, 6] }]),
    ]
    expect(spreadTargets(mixed, BENCH, 'reps').map(x => x.rid)).toEqual(['a'])
    expect(spreadTargets(mixed, BENCH, 'time').map(x => x.rid)).toEqual(['b'])
  })

  it('copes with no routines and with routines without slots', () => {
    expect(spreadTargets(undefined, BENCH, 'reps')).toEqual([])
    expect(spreadTargets([{ id: 'x', name: 'X' } as any], BENCH, 'reps')).toEqual([])
  })
})

describe('spreadProgression', () => {
  it('copies rule, step, rep range and deload, and keeps the slot’s own plan', () => {
    const routines = [
      routine('a', 'Lower A', [{ id: BENCH, sets: 3, reps: 12, repsMin: 8, weight: 60, prog: 'double', inc: 2.5, deloadFactor: 0.85 }]),
      routine('b', 'Lower B', [{ id: BENCH, sets: 4, reps: 6, weight: 70, restSec: 180, note: 'pause', warmupSets: 2, backoff: true, sg: 'g1', futureField: 1 }]),
    ]
    const source = routines[0].ex[0]
    const changed = spreadProgression(routines, BENCH, source, routines[0], 'linear', { rid: 'a', index: 0 })
    expect(changed).toEqual([{ rid: 'b', name: 'Lower B', index: 0 }])
    expect(routines[1].ex[0]).toEqual({ id: BENCH, sets: 4, reps: 12, repsMin: 8, weight: 70, restSec: 180, note: 'pause', warmupSets: 2, backoff: true, sg: 'g1', futureField: 1, prog: 'double', inc: 2.5, deloadFactor: 0.85 })
  })

  it('clears what the source does not set, so the slot takes the default as the source does', () => {
    const routines = [
      routine('a', 'A', [{ id: BENCH, sets: 3, reps: 5, prog: 'linear' }]),
      routine('b', 'B', [{ id: BENCH, sets: 3, reps: 5, prog: 'linear', inc: 5, deloadFactor: 0.8, restMin: 45, tm: 100, tmU: 'kg' }]),
    ]
    spreadProgression(routines, BENCH, routines[0].ex[0], routines[0], 'linear')
    expect(routines[1].ex[0]).toEqual({ id: BENCH, sets: 3, reps: 5, prog: 'linear' })
  })

  it('a source following its routine leaves a target following a routine with the same rule', () => {
    const routines = [
      routine('a', 'A', [{ id: BENCH, sets: 3, reps: 5, inc: 2.5 }], 'linear'),
      routine('b', 'B', [{ id: BENCH, sets: 3, reps: 5, prog: 'greyskull' }]),
    ]
    spreadProgression(routines, BENCH, routines[0].ex[0], routines[0], 'linear')
    expect(routines[1].ex[0]).toEqual({ id: BENCH, sets: 3, reps: 5, inc: 2.5 })
    expect(policyFor(routines[1].ex[0] as any, routines[1], 'reps', 'linear')).toBe('linear')
  })

  it('writes the rule out where the target’s routine follows another one', () => {
    const routines = [
      routine('a', 'A', [{ id: BENCH, sets: 3, reps: 10, repsMin: 8 }], 'double'),
      routine('b', 'B', [{ id: BENCH, sets: 3, reps: 5 }], 'linear'),
    ]
    spreadProgression(routines, BENCH, routines[0].ex[0], routines[0], 'linear')
    expect(routines[1].ex[0]).toMatchObject({ prog: 'double', reps: 10, repsMin: 8 })
    expect(policyFor(routines[1].ex[0] as any, routines[1], 'reps', 'linear')).toBe('double')
  })

  it('the rule each target runs ends up the source’s, whatever the routines say', () => {
    for (const srcRule of [undefined, 'linear', 'double', 'triple', 'off']) {
      for (const srcRoutineRule of [undefined, 'linear', 'double', 'greyskull']) {
        for (const tgtRoutineRule of [undefined, 'linear', 'double', 'off']) {
          const routines = [
            routine('a', 'A', [{ id: BENCH, sets: 3, reps: 10, repsMin: 8, ...(srcRule ? { prog: srcRule } : {}) }], srcRoutineRule),
            routine('b', 'B', [{ id: BENCH, sets: 3, reps: 6, prog: 'undulating' }], tgtRoutineRule),
          ]
          spreadProgression(routines, BENCH, routines[0].ex[0], routines[0], 'linear')
          const want = policyFor(routines[0].ex[0] as any, routines[0], 'reps', 'linear')
          expect(policyFor(routines[1].ex[0] as any, routines[1], 'reps', 'linear')).toBe(want)
        }
      }
    }
  })

  it('a per-side slot and a both-sides slot do not share a range: neither is the other’s target', () => {
    // side: true counts the reps of both sides, so 9 to 15 there is not 9 to 15 here
    const routines = [
      routine('a', 'A', [{ id: BENCH, sets: 3, reps: 15, repsMin: 9, prog: 'double' }]),
      routine('b', 'B', [{ id: BENCH, sets: 3, reps: 10, side: true }]),
      routine('c', 'C', [{ id: BENCH, sets: 3, reps: 16, repsMin: 10, side: true, prog: 'double' }]),
    ]
    expect(spreadTargets(routines, BENCH, 'reps', { rid: 'a', index: 0 }).map(x => x.rid)).toEqual([])
    expect(spreadTargets(routines, BENCH, 'reps', { rid: 'c', index: 0 }, true).map(x => x.rid)).toEqual(['b'])
    expect(spreadProgression(routines, BENCH, routines[0].ex[0], routines[0], 'linear', { rid: 'a', index: 0 })).toEqual([])
    expect(spreadProgression(routines, BENCH, routines[2].ex[0], routines[2], 'linear', { rid: 'c', index: 0 }).map(x => x.rid)).toEqual(['b'])
    expect(routines[1].ex[0]).toEqual({ id: BENCH, sets: 3, reps: 16, repsMin: 10, side: true, prog: 'double' })
    expect(routines[0].ex[0]).toEqual({ id: BENCH, sets: 3, reps: 15, repsMin: 9, prog: 'double' })
  })

  it('a rule that does not climb a range keeps the target’s reps and takes its rep floor away', () => {
    // as the sheet saves it: a floor left behind would start a ladder at 8 and show "8 to 12"
    for (const rule of ['linear', 'ladder', 'greyskull', 'off']) {
      const routines = [
        routine('a', 'A', [{ id: BENCH, sets: 3, reps: 5, prog: rule, inc: 2.5 }]),
        routine('b', 'B', [{ id: BENCH, sets: 3, reps: 12, repsMin: 8, prog: 'double' }]),
      ]
      spreadProgression(routines, BENCH, routines[0].ex[0], routines[0], 'linear')
      expect(routines[1].ex[0]).toEqual({ id: BENCH, sets: 3, reps: 12, prog: rule, inc: 2.5 })
    }
  })

  it('reports and rewrites only the slots it changes', () => {
    const same = { inc: 2.5, sets: 4, id: BENCH, repsMin: 8, reps: 12, prog: 'double' }
    const routines = [
      routine('a', 'A', [{ id: BENCH, sets: 3, reps: 12, repsMin: 8, prog: 'double', inc: 2.5 }]),
      routine('b', 'B', [same]),
      routine('c', 'C', [{ id: BENCH, sets: 3, reps: 6 }]),
    ]
    const changed = spreadProgression(routines, BENCH, routines[0].ex[0], routines[0], 'linear')
    expect(changed).toEqual([{ rid: 'c', name: 'C', index: 0 }])
    // the very object, key order and all: nothing for a sync to see as an edit
    expect(routines[1].ex[0]).toBe(same)
    expect(Object.keys(routines[1].ex[0])).toEqual(['inc', 'sets', 'id', 'repsMin', 'reps', 'prog'])
  })

  it('keeps a bodyweight rep ceiling at or above the copied reps', () => {
    const routines = [
      routine('a', 'A', [{ id: BENCH, sets: 3, reps: 20, repsMin: 15, weight: 0, prog: 'double' }]),
      routine('b', 'B', [{ id: BENCH, sets: 3, reps: 10, weight: 0, repsMax: 12 }]),
      routine('c', 'C', [{ id: BENCH, sets: 3, reps: 10, weight: 0, repsMax: 30 }]),
    ]
    spreadProgression(routines, BENCH, routines[0].ex[0], routines[0], 'linear', { rid: 'a', index: 0 })
    expect(routines[1].ex[0]).toMatchObject({ reps: 20, repsMin: 15, repsMax: 20 })
    expect(routines[2].ex[0]).toMatchObject({ reps: 20, repsMin: 15, repsMax: 30 })
  })

  it('Greyskull brings its last set to failure along, unless the target chose its own', () => {
    const routines = [
      routine('a', 'A', [{ id: BENCH, sets: 3, reps: 5, prog: 'greyskull', lastToFailure: true }]),
      routine('b', 'B', [{ id: BENCH, sets: 3, reps: 5 }]),
      routine('c', 'C', [{ id: BENCH, sets: 3, reps: 5, failureSets: [1] }]),
      routine('d', 'D', [{ id: BENCH, sets: 3, reps: 5, lastToFailure: false }]),
    ]
    spreadProgression(routines, BENCH, routines[0].ex[0], routines[0], 'linear', { rid: 'a', index: 0 })
    expect(routines[1].ex[0]).toEqual({ id: BENCH, sets: 3, reps: 5, prog: 'greyskull', lastToFailure: true })
    expect(routines[2].ex[0]).toEqual({ id: BENCH, sets: 3, reps: 5, failureSets: [1], prog: 'greyskull' })
    expect(routines[3].ex[0]).toEqual({ id: BENCH, sets: 3, reps: 5, lastToFailure: false, prog: 'greyskull' })
  })

  it('keeps a set ceiling only where it is above the slot’s sets', () => {
    const routines = [
      routine('a', 'A', [{ id: BENCH, sets: 3, reps: 10, repsMin: 8, prog: 'triple', setsMax: 5 }]),
      routine('b', 'B', [{ id: BENCH, sets: 4, reps: 8 }]),
      routine('c', 'C', [{ id: BENCH, sets: 5, reps: 8 }]),
    ]
    spreadProgression(routines, BENCH, routines[0].ex[0], routines[0], 'linear')
    expect(routines[1].ex[0].setsMax).toBe(5)
    expect('setsMax' in routines[2].ex[0]).toBe(false)
  })

  it('copies a training max with its unit and the cycle numbers', () => {
    const source = { id: BENCH, sets: 3, reps: 8, repsMin: 6, prog: 'accumulation', tm: 100, tmU: 'kg', tmInc: 5, intSets: 4, intPct: 85 }
    const routines = [routine('a', 'A', [source]), routine('b', 'B', [{ id: BENCH, sets: 3, reps: 5 }])]
    spreadProgression(routines, BENCH, source, routines[0], 'linear')
    expect(routines[1].ex[0]).toMatchObject({ prog: 'accumulation', tm: 100, tmU: 'kg', tmInc: 5, intSets: 4, intPct: 85, reps: 8, repsMin: 6 })
  })

  it('does not touch other exercises, other modes or pyramids', () => {
    const time = { id: BENCH, mode: 'time', sets: 3, sec: 30, inc: 5 }
    const pyr = { id: BENCH, sets: 3, reps: 8, pyramid: [10, 8, 6] }
    const other = { id: OTHER, sets: 3, reps: 10, prog: 'linear' }
    const routines = [
      routine('a', 'A', [{ id: BENCH, sets: 3, reps: 12, repsMin: 8, prog: 'double' }]),
      routine('b', 'B', [time, pyr, other]),
    ]
    const before = JSON.stringify(routines[1])
    expect(spreadProgression(routines, BENCH, routines[0].ex[0], routines[0], 'linear', { rid: 'a', index: 0 })).toEqual([])
    expect(JSON.stringify(routines[1])).toBe(before)
  })

  it('spreads a hold’s seconds step to the other holds', () => {
    const routines = [
      routine('a', 'A', [{ id: BENCH, mode: 'time', sets: 3, sec: 30, prog: 'time', inc: 10 }]),
      routine('b', 'B', [{ id: BENCH, mode: 'time', sets: 2, sec: 45 }]),
    ]
    spreadProgression(routines, BENCH, routines[0].ex[0], routines[0], 'linear')
    expect(routines[1].ex[0]).toEqual({ id: BENCH, mode: 'time', sets: 2, sec: 45, prog: 'time', inc: 10 })
  })

  it('is the same done twice, and on the source slot itself', () => {
    const routines = [
      routine('a', 'A', [{ id: BENCH, sets: 3, reps: 12, repsMin: 8, inc: 2.5, setsMax: 5 }], 'triple'),
      routine('b', 'B', [{ id: BENCH, sets: 3, reps: 6 }]),
    ]
    spreadProgression(routines, BENCH, { ...routines[0].ex[0] }, routines[0], 'linear')
    const once = structuredClone(routines)
    spreadProgression(routines, BENCH, { ...routines[0].ex[0] }, routines[0], 'linear')
    expect(routines).toEqual(once)
    expect(routines[0].ex[0]).toEqual({ id: BENCH, sets: 3, reps: 12, repsMin: 8, inc: 2.5, setsMax: 5 })
  })

  it('every field it copies is one the exercise sheet manages', () => {
    for (const key of SPREAD_KEYS) expect(EDITOR_KEYS).toContain(key)
    // and so a later edit of the target in the sheet can clear or change it again
    expect(mergeSlotEdit({ id: BENCH, prog: 'double', inc: 2.5 }, { sets: 3 })).toEqual({ id: BENCH, sets: 3 })
  })
})
