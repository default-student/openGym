// One exercise in several routines (discussions #1561, #2019): an exercise marked as shared
// (S.progShared) has its progression copied to its other slots where the source is plain. The
// sheet copies what it saves (spreadProgression), a slot made in the routine editor without the
// sheet takes what the others have (adoptShared, seedShared). A copy of the rule and its numbers,
// the rule always written out, and nothing else of the slot.
import { describe, expect, it } from 'vitest'
import { spreadProgression, spreadTargets, spreadNames, SPREAD_KEYS, isProgShared, withProgShared, sharedSource, seedShared, adoptShared } from './progression-spread.ts'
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

  it('a mode without a rule to pick has nothing to share', () => {
    const cardio = [
      routine('a', 'A', [{ id: BENCH, mode: 'cardio', sets: 1, min: 20, speed: 8 }]),
      routine('b', 'B', [{ id: BENCH, mode: 'distance', sets: 1, m: 20 }]),
    ]
    expect(spreadTargets(cardio, BENCH, 'cardio')).toEqual([])
    expect(spreadTargets(cardio, BENCH, 'distance')).toEqual([])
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

  it('a source following its routine gives the target that rule written out, also where the target’s routine says the same', () => {
    const routines = [
      routine('a', 'A', [{ id: BENCH, sets: 3, reps: 5, inc: 2.5 }], 'linear'),
      routine('b', 'B', [{ id: BENCH, sets: 3, reps: 5, prog: 'greyskull' }]),
      routine('c', 'C', [{ id: BENCH, sets: 3, reps: 5, inc: 2.5 }], 'linear'),
    ]
    const changed = spreadProgression(routines, BENCH, routines[0].ex[0], routines[0], 'linear', { rid: 'a', index: 0 })
    expect(changed.map(x => x.rid)).toEqual(['b', 'c'])
    expect(routines[1].ex[0]).toEqual({ id: BENCH, sets: 3, reps: 5, inc: 2.5, prog: 'linear' })
    expect(routines[2].ex[0]).toEqual({ id: BENCH, sets: 3, reps: 5, inc: 2.5, prog: 'linear' })
  })

  it('the rule is written out on every slot, so a later change of a routine’s or the profile’s rule changes nothing', () => {
    // The sheet's copy leaves no slot out: the saved one gets its rule written out with the others.
    const routines = [
      routine('a', 'A', [{ id: BENCH, sets: 3, reps: 10, repsMin: 8, inc: 2.5 }], 'double'),
      routine('b', 'B', [{ id: BENCH, sets: 4, reps: 10, repsMin: 8, inc: 2.5 }], 'double'),
      routine('c', 'C', [{ id: BENCH, sets: 2, reps: 5 }]),
    ]
    const changed = spreadProgression(routines, BENCH, { ...routines[0].ex[0] }, routines[0], 'linear')
    expect(changed.map(x => x.rid)).toEqual(['a', 'b', 'c'])
    // nothing but the rule is new on the source slot
    expect(routines[0].ex[0]).toEqual({ id: BENCH, sets: 3, reps: 10, repsMin: 8, inc: 2.5, prog: 'double' })
    for (const r of routines) expect(r.ex[0].prog).toBe('double')
    routines[0].prog = 'linear'
    delete routines[1].prog
    routines[2].prog = 'greyskull'
    for (const fallback of ['linear', 'off', 'triple']) {
      for (const r of routines) expect(policyFor(r.ex[0] as any, r, 'reps', fallback)).toBe('double')
    }
  })

  it('a source without a routine follows the profile’s rule, which is the one written out', () => {
    // "Add to my plan" with several routines ticked: the sheet has no routine and shows the profile's rule
    const routines = [
      routine('a', 'A', [{ id: BENCH, sets: 3, reps: 5, prog: 'linear', inc: 5 }], 'linear'),
      routine('b', 'B', [{ id: BENCH, sets: 3, reps: 10, repsMin: 8 }], 'greyskull'),
    ]
    spreadProgression(routines, BENCH, { sets: 3, mode: 'reps', reps: 10, repsMin: 8 }, null, 'double')
    expect(routines[0].ex[0]).toEqual({ id: BENCH, sets: 3, reps: 10, repsMin: 8, prog: 'double' })
    expect(routines[1].ex[0]).toEqual({ id: BENCH, sets: 3, reps: 10, repsMin: 8, prog: 'double' })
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
    // made again it changes nothing: the ceiling is only ever lifted to the reps, as the sheet saves it
    expect(spreadProgression(routines, BENCH, routines[0].ex[0], routines[0], 'linear', { rid: 'a', index: 0 })).toEqual([])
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

  it('Greyskull’s last set to failure comes only with the rule: a slot already running it keeps its none', () => {
    const routines = [
      routine('a', 'A', [{ id: BENCH, sets: 3, reps: 5, prog: 'greyskull', lastToFailure: true, inc: 2.5 }]),
      routine('b', 'B', [{ id: BENCH, sets: 3, reps: 5, prog: 'greyskull' }]),
      routine('c', 'C', [{ id: BENCH, sets: 3, reps: 5 }], 'greyskull'),
      routine('d', 'D', [{ id: BENCH, sets: 3, reps: 5, prog: 'linear' }]),
    ]
    const copy = () => spreadProgression(routines, BENCH, routines[0].ex[0], routines[0], 'linear', { rid: 'a', index: 0 })
    copy()
    expect(routines[1].ex[0]).toEqual({ id: BENCH, sets: 3, reps: 5, prog: 'greyskull', inc: 2.5 })
    expect(routines[2].ex[0]).toEqual({ id: BENCH, sets: 3, reps: 5, prog: 'greyskull', inc: 2.5 })
    expect(routines[3].ex[0]).toEqual({ id: BENCH, sets: 3, reps: 5, prog: 'greyskull', inc: 2.5, lastToFailure: true })
    // The copy is made on every save of the sheet. Switched off on D since, it stays off.
    delete routines[3].ex[0].lastToFailure
    expect(copy()).toEqual([])
    expect('lastToFailure' in routines[3].ex[0]).toBe(false)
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

  it('a source that has reached the ceiling, and so carries none, leaves the others theirs', () => {
    // the sheet saves no ceiling at or below the sets: five sets under triple say nothing against "up to 5"
    const routines = [
      routine('a', 'A', [{ id: BENCH, sets: 5, reps: 10, repsMin: 8, prog: 'triple', inc: 5 }]),
      routine('b', 'B', [{ id: BENCH, sets: 3, reps: 10, repsMin: 8, prog: 'triple', setsMax: 5 }]),
      routine('c', 'C', [{ id: BENCH, sets: 3, reps: 10, repsMin: 8, prog: 'triple', setsMax: 7 }]),
    ]
    spreadProgression(routines, BENCH, routines[0].ex[0], routines[0], 'linear', { rid: 'a', index: 0 })
    expect(routines[1].ex[0]).toEqual({ id: BENCH, sets: 3, reps: 10, repsMin: 8, prog: 'triple', inc: 5, setsMax: 5 })
    // a ceiling above the source's sets is one the source could have had and does not
    expect(routines[2].ex[0]).toEqual({ id: BENCH, sets: 3, reps: 10, repsMin: 8, prog: 'triple', inc: 5 })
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

  it('is the same done twice, and on the source slot itself only writes the rule out', () => {
    const routines = [
      routine('a', 'A', [{ id: BENCH, sets: 3, reps: 12, repsMin: 8, inc: 2.5, setsMax: 5 }], 'triple'),
      routine('b', 'B', [{ id: BENCH, sets: 3, reps: 6 }]),
    ]
    spreadProgression(routines, BENCH, { ...routines[0].ex[0] }, routines[0], 'linear')
    const once = structuredClone(routines)
    expect(spreadProgression(routines, BENCH, { ...routines[0].ex[0] }, routines[0], 'linear')).toEqual([])
    expect(routines).toEqual(once)
    expect(routines[0].ex[0]).toEqual({ id: BENCH, sets: 3, reps: 12, repsMin: 8, inc: 2.5, setsMax: 5, prog: 'triple' })
  })

  it('does nothing in a mode without a rule to pick', () => {
    const routines = [
      routine('a', 'A', [{ id: BENCH, mode: 'cardio', sets: 1, min: 20, speed: 8 }]),
      routine('b', 'B', [{ id: BENCH, mode: 'cardio', sets: 1, min: 30, speed: 9, inc: 5 }]),
    ]
    const before = JSON.stringify(routines)
    expect(spreadProgression(routines, BENCH, routines[0].ex[0], routines[0], 'linear')).toEqual([])
    expect(JSON.stringify(routines)).toBe(before)
  })

  it('every field it copies is one the exercise sheet manages', () => {
    for (const key of SPREAD_KEYS) expect(EDITOR_KEYS).toContain(key)
    // and so a later edit of the target in the sheet can clear or change it again
    expect(mergeSlotEdit({ id: BENCH, prog: 'double', inc: 2.5 }, { sets: 3 })).toEqual({ id: BENCH, sets: 3 })
  })
})

describe('a source whose rule does not fit its mode', () => {
  // The sheet leaves a reps slot's rule and step on it when it is switched to time.
  const plan = () => [
    { id: 'a', name: 'A', ex: [{ id: '0025', sets: 3, mode: 'time', sec: 45, weight: 40, prog: 'double', inc: 2.5 }] },
    { id: 'c', name: 'C', ex: [{ id: '0025', sets: 3, mode: 'time', sec: 30, weight: 0, prog: 'time', inc: 5 }] },
  ]
  it('is not copied to the exercise\'s holds', () => {
    const routines = plan()
    expect(spreadProgression(routines as never, '0025', routines[0]!.ex[0]!, routines[0] as never, 'linear')).toEqual([])
    expect(routines).toEqual(plan())
  })
  it('is not what a new slot takes: the first slot with a rule of its mode is', () => {
    const routines = plan()
    const fresh = { id: '0025', sets: 2, mode: 'time', sec: 20, weight: 0 }
    expect(sharedSource(routines as never, '0025', 'time', false)!.routine.id).toBe('c')
    expect(adoptShared(routines as never, { '0025': true }, fresh, null, 'linear')).toMatchObject({ prog: 'time', inc: 5, sec: 20 })
  })
})

describe('isProgShared, withProgShared', () => {
  it('only an entry that is exactly true counts', () => {
    expect(isProgShared({ [BENCH]: true }, BENCH)).toBe(true)
    expect(isProgShared({ [BENCH]: true }, OTHER)).toBe(false)
    expect(isProgShared({ [BENCH]: 1 }, BENCH)).toBe(false)
    expect(isProgShared({ [BENCH]: 'true' }, BENCH)).toBe(false)
    expect(isProgShared({ [BENCH]: false }, BENCH)).toBe(false)
    for (const none of [undefined, null, [], 'x', 3, true]) expect(isProgShared(none, BENCH)).toBe(false)
    expect(isProgShared({}, 'constructor')).toBe(false)
  })

  it('sets and removes the entry in a new map', () => {
    const map = { [OTHER]: true }
    const on = withProgShared(map, BENCH, true)
    expect(on).toEqual({ [OTHER]: true, [BENCH]: true })
    expect(map).toEqual({ [OTHER]: true })
    const off = withProgShared(on, BENCH, false)
    expect(off).toEqual({ [OTHER]: true })
    expect(on).toEqual({ [OTHER]: true, [BENCH]: true })
    expect(withProgShared(off, BENCH, false)).toEqual({ [OTHER]: true })
    expect(withProgShared(undefined, BENCH, true)).toEqual({ [BENCH]: true })
    expect(withProgShared(null, BENCH, false)).toEqual({})
    expect(withProgShared(['x'], BENCH, true)).toEqual({ [BENCH]: true })
  })
})

describe('sharedSource, seedShared', () => {
  const routines = [
    routine('a', 'A', [{ id: BENCH, sets: 3, reps: 8, pyramid: [10, 8, 6] }, { id: BENCH, mode: 'time', sets: 3, sec: 30, prog: 'time', inc: 10 }]),
    routine('b', 'B', [{ id: BENCH, sets: 4, reps: 12, repsMin: 8, weight: 70, inc: 2.5, deloadFactor: 0.85, note: 'pause' }], 'double'),
    routine('c', 'C', [{ id: BENCH, sets: 3, reps: 16, repsMin: 10, side: true, prog: 'double' }]),
  ]

  it('finds the first slot a copy can be taken from, or the first planned a given way', () => {
    expect(sharedSource(routines, BENCH)).toEqual({ slot: routines[0].ex[1], routine: routines[0] })
    expect(sharedSource(routines, BENCH, 'reps')?.routine.id).toBe('b')
    expect(sharedSource(routines, BENCH, 'reps', true)?.routine.id).toBe('c')
    expect(sharedSource(routines, BENCH, 'time', true)).toBeNull()
    expect(sharedSource(routines, OTHER)).toBeNull()
    expect(sharedSource(undefined, BENCH)).toBeNull()
  })

  it('a new slot of a shared exercise starts from the progression of one planned the same way, the rule written out', () => {
    const start = { sets: 3, mode: 'reps', reps: 10, weight: 20 }
    // B follows its routine's double: the new slot gets that rule as its own, whatever its routine says
    for (const into of [{ prog: 'linear' }, { prog: 'double' }, null]) {
      expect(seedShared(routines, { [BENCH]: true }, BENCH, start, into, 'linear')).toEqual({ sets: 3, mode: 'reps', reps: 12, repsMin: 8, weight: 20, inc: 2.5, deloadFactor: 0.85, prog: 'double' })
    }
    expect(seedShared(routines, { [BENCH]: true }, BENCH, { sets: 2, mode: 'time', sec: 45 }, null, 'linear')).toEqual({ sets: 2, mode: 'time', sec: 45, prog: 'time', inc: 10 })
    expect(start).toEqual({ sets: 3, mode: 'reps', reps: 10, weight: 20 })
  })

  it('is what the copies then leave alone', () => {
    const seed = seedShared(routines, { [BENCH]: true }, BENCH, { sets: 3, mode: 'reps', reps: 10, weight: 20 }, null, 'linear')
    const next = [...structuredClone(routines), routine('d', 'D', [{ id: BENCH, ...seed }])]
    expect(adoptShared(next, { [BENCH]: true }, next[3].ex[0], next[3], 'linear', { rid: 'd', index: 0 })).toBe(next[3].ex[0])
  })

  it('nothing to start from: not shared, or no slot planned that way', () => {
    expect(seedShared(routines, {}, BENCH, { sets: 3, mode: 'reps', reps: 10 }, null, 'linear')).toBeNull()
    expect(seedShared(routines, undefined, BENCH, { sets: 3, mode: 'reps', reps: 10 }, null, 'linear')).toBeNull()
    expect(seedShared(routines, { [OTHER]: true }, OTHER, { sets: 3, mode: 'reps', reps: 10 }, null, 'linear')).toBeNull()
    expect(seedShared(routines, { [BENCH]: true }, BENCH, { sets: 1, mode: 'distance', m: 20 }, null, 'linear')).toBeNull()
    expect(seedShared(routines, { [BENCH]: true }, BENCH, { sets: 2, mode: 'time', sec: 45, side: true }, null, 'linear')).toBeNull()
  })
})

describe('adoptShared', () => {
  const SHARED = { [BENCH]: true }
  const plan = () => [
    routine('a', 'Lower A', [{ id: OTHER, sets: 3, reps: 10 }, { id: BENCH, sets: 3, reps: 12, repsMin: 8, weight: 60, inc: 2.5, deloadFactor: 0.85, note: 'pause' }], 'double'),
    routine('b', 'Lower B', [{ id: BENCH, sets: 4, reps: 5, weight: 70, prog: 'linear', inc: 5 }]),
    routine('c', 'Push', []),
  ]

  it('a slot made without the sheet takes the progression of the first slot planned the same way, and keeps its own plan', () => {
    const routines = plan()
    const slot = { id: BENCH, sets: 3, mode: 'reps', reps: 10, weight: 20, restSec: 90, sg: 'g1' }
    const next = adoptShared(routines, SHARED, slot, routines[2], 'linear')
    // Lower A's slot follows its routine's double: the rule it runs is written out
    expect(next).toEqual({ id: BENCH, sets: 3, mode: 'reps', reps: 12, repsMin: 8, weight: 20, restSec: 90, sg: 'g1', inc: 2.5, deloadFactor: 0.85, prog: 'double' })
    // a new object: neither the slot handed in nor the plan is written
    expect(slot).toEqual({ id: BENCH, sets: 3, mode: 'reps', reps: 10, weight: 20, restSec: 90, sg: 'g1' })
    expect(routines).toEqual(plan())
  })

  it('the rule and step an exercise replaced in the slot left behind give way to the shared ones', () => {
    // what a quick replace carries over from the old exercise (lib/routines.ts replaceSlotExercise)
    const routines = plan()
    const carried = { id: BENCH, sets: 5, mode: 'reps', reps: 5, weight: 100, prog: 'triple', inc: 10, setsMax: 7, tm: 120, tmU: 'kg', note: 'belt' }
    expect(adoptShared(routines, SHARED, carried, routines[2], 'linear')).toEqual({ id: BENCH, sets: 5, mode: 'reps', reps: 12, repsMin: 8, weight: 100, note: 'belt', inc: 2.5, deloadFactor: 0.85, prog: 'double' })
  })

  it('the rule is written out: the new slot does not follow its routine’s or the profile’s rule later', () => {
    const routines = plan()
    const next = adoptShared(routines, SHARED, { id: BENCH, sets: 3, reps: 10 }, { prog: 'double' }, 'double')
    expect(next.prog).toBe('double')
    for (const later of [{ prog: 'linear' }, { prog: 'greyskull' }, null]) expect(policyFor(next as any, later, 'reps', 'off')).toBe('double')
  })

  it('a slot already in the plan is not its own source', () => {
    const routines = plan()
    routines[2].ex.push({ id: BENCH, sets: 2, reps: 10, prog: 'greyskull' })
    routines.unshift(routines.pop()!)
    // Push is first in the plan now: without `skip` the slot would find itself
    expect(adoptShared(routines, SHARED, routines[0].ex[0], routines[0], 'linear')).toBe(routines[0].ex[0])
    expect(adoptShared(routines, SHARED, routines[0].ex[0], routines[0], 'linear', { rid: 'c', index: 0 })).toEqual({ id: BENCH, sets: 2, reps: 12, repsMin: 8, inc: 2.5, deloadFactor: 0.85, prog: 'double' })
  })

  it('Greyskull’s last set to failure comes along onto a slot that takes up the rule', () => {
    const routines = [routine('a', 'A', [{ id: BENCH, sets: 3, reps: 5, prog: 'greyskull', lastToFailure: true }])]
    expect(adoptShared(routines, SHARED, { id: BENCH, sets: 3, reps: 5 }, null, 'linear')).toEqual({ id: BENCH, sets: 3, reps: 5, prog: 'greyskull', lastToFailure: true })
  })

  it('nothing to take: the very slot comes back', () => {
    const routines = plan()
    const same = (slot: any, shared: unknown = SHARED, list: any = routines) => expect(adoptShared(list, shared, slot, null, 'linear')).toBe(slot)
    // not shared
    same({ id: BENCH, sets: 3, reps: 10 }, {})
    same({ id: BENCH, sets: 3, reps: 10 }, null)
    same({ id: OTHER, sets: 3, reps: 10 })
    // a pyramid is never progressed
    same({ id: BENCH, sets: 3, reps: 8, pyramid: [10, 8, 6] })
    // no slot planned that way: a hold, one side at a time, or no slot at all
    same({ id: BENCH, mode: 'time', sets: 2, sec: 45 })
    same({ id: BENCH, sets: 3, reps: 10, side: true })
    same({ id: BENCH, sets: 3, reps: 10 }, SHARED, [])
    same({ id: BENCH, sets: 3, reps: 10 }, SHARED, null)
    // a mode without a rule to pick
    const cardio = [routine('a', 'A', [{ id: BENCH, mode: 'cardio', sets: 1, min: 20, speed: 8 }])]
    same({ id: BENCH, mode: 'cardio', sets: 1, min: 10, speed: 7 }, SHARED, cardio)
  })
})
