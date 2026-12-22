// @vitest-environment happy-dom
// One progression for an exercise in every routine (lib/progression-spread.ts, S.progShared).
// Nothing keeps the slots the same by itself, so a slot the routine editor makes without the
// exercise's sheet takes the shared progression where it is made: "+" on a picker row when adding,
// and "+" when replacing. A replacement opened in its sheet first is shown that progression too.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const sheets = vi.hoisted(() => ({
  exConfigSheet: vi.fn(), exercisePicker: vi.fn(), glyphPicker: vi.fn(), confirmSheet: vi.fn(),
}))
vi.mock('../lib/api.js', () => ({ api: vi.fn(() => Promise.resolve({})) }))
vi.mock('../sheets.jsx', () => sheets)
vi.mock('../components/Media.jsx', () => ({ Thumb: () => null }))
vi.mock('../components/BodyMap.jsx', () => ({ default: () => null }))

import RoutineEdit from './RoutineEdit.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { EXIDX } from '../lib/exercises.ts'
import { policyFor } from '../lib/progression.ts'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const clone = value => JSON.parse(JSON.stringify(value))
const BENCH = '0025', DB_BENCH = '0289', ROW = '0027'
// The old exercise's own rule and step, which a replace carries over with the slot.
const dbSlot = { id: DB_BENCH, sg: 'g1', sets: 4, mode: 'reps', reps: 6, weight: 30, prog: 'linear', inc: 5, note: 'slow', restSec: 120 }
const rowSlot = { id: ROW, sg: 'g1', sets: 3, mode: 'reps', reps: 10, weight: 50 }
// The bench as its other routine plans it: it follows that routine's double progression.
const benchSlot = { id: BENCH, sets: 5, mode: 'reps', reps: 12, repsMin: 8, weight: 80, inc: 2.5, deloadFactor: 0.85, note: 'pause' }
const SHARED = { prog: 'double', inc: 2.5, deloadFactor: 0.85, reps: 12, repsMin: 8 }
let root, host, picker

function mount(progShared = { [BENCH]: true }) {
  const S = clone(DEF)
  S.routines = [
    { id: 'r1', name: 'Push', emoji: 'dumbbell', ex: [clone(dbSlot), clone(rowSlot)] },
    { id: 'r2', name: 'Upper', emoji: 'dumbbell', prog: 'double', ex: [clone(benchSlot)] },
  ]
  S.progShared = progShared
  useStore.setState({ S, user: null })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => root.render(<MemoryRouter initialEntries={['/plan/r/r1']}><Routes><Route path="/plan/r/:id" element={<RoutineEdit />} /></Routes></MemoryRouter>))
}
const routines = () => useStore.getState().S.routines
const slots = () => routines()[0].ex
// "Add exercise": the picker's callback.
function openAdd() {
  act(() => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === 'Add exercise').click())
  return sheets.exercisePicker.mock.calls.at(-1)[0]
}
// Tap the first row, then Replace on its settings sheet: the picker's callback.
function openReplace() {
  act(() => host.querySelector('[data-routine-row] .item .tap-main').click())
  const onReplace = sheets.exConfigSheet.mock.calls[0][6]
  act(() => onReplace())
  return sheets.exercisePicker.mock.calls.at(-1)[0]
}

beforeEach(() => {
  localStorage.clear()
  Object.values(sheets).forEach(mock => mock.mockReset())
  picker = { close: vi.fn() }
  sheets.exercisePicker.mockImplementation(() => picker)
  useUI.setState({ toastMsg: '' })
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('RoutineEdit: a slot of a shared exercise made without its sheet', () => {
  it('"+" when adding: the new slot takes the progression the other routine runs, the rule written out', () => {
    mount()
    const onPick = openAdd()
    act(() => onPick(EXIDX[BENCH], true))
    expect(slots()).toHaveLength(3)
    const added = slots()[2]
    expect(added).toMatchObject({ id: BENCH, mode: 'reps', ...SHARED })
    // its own plan is the usual start, not the other routine's five sets at 80
    expect(added.sets).toBe(3)
    expect(added.note).toBeUndefined()
    // this routine sets no rule and the profile's is linear: written out, the slot runs double all the same
    expect(policyFor(added, routines()[0], 'reps', 'linear')).toBe('double')
    // the other routine is not written: its slot still follows its routine, and carries no stamp
    expect(routines()[1].ex).toEqual([benchSlot])
    expect(routines()[1]._ts).toBeUndefined()
    expect(sheets.exConfigSheet).not.toHaveBeenCalled()
  })

  it('"+" when adding an exercise that is not shared starts as it always did', () => {
    mount({})
    const onPick = openAdd()
    act(() => onPick(EXIDX[BENCH], true))
    const added = slots()[2]
    expect(added.id).toBe(BENCH)
    for (const key of ['prog', 'inc', 'deloadFactor', 'repsMin']) expect(key in added).toBe(false)
  })

  it('"+" when adding a second slot in the same routine takes the first one’s; an exercise planned nowhere has nothing to take', () => {
    mount({ [ROW]: true })
    // the row is in this routine only: a second slot of it takes that one's progression
    useStore.getState().update(s => { Object.assign(s.routines[0].ex[1], { prog: 'triple', inc: 1.25, setsMax: 5 }) })
    const onPick = openAdd()
    act(() => onPick(EXIDX[ROW], true))
    expect(slots()[2]).toMatchObject({ id: ROW, prog: 'triple', inc: 1.25, setsMax: 5 })
    // and one of an exercise shared but planned nowhere stays the usual start
    useStore.getState().update(s => { s.progShared = { [ROW]: true, '0043': true } })
    act(() => onPick(EXIDX['0043'], true))
    expect('prog' in slots()[3]).toBe(false)
  })

  it('"+" when replacing: the shared progression goes over the old exercise’s rule and step, the slot’s plan stays', () => {
    mount()
    const onPick = openReplace()
    act(() => onPick(EXIDX[BENCH], true))
    expect(slots()[0]).toEqual({ id: BENCH, sg: 'g1', sets: 4, mode: 'reps', weight: 30, note: 'slow', restSec: 120, ...SHARED })
    expect(slots()[1]).toEqual(rowSlot)
    expect(routines()[1].ex).toEqual([benchSlot])
    expect(routines()[1]._ts).toBeUndefined()
    expect(useUI.getState().toastMsg).toBe('Replaced with “Barbell Bench Press”')
  })

  it('"+" when replacing with an exercise that is not shared carries the old rule over, as before', () => {
    mount({})
    const onPick = openReplace()
    act(() => onPick(EXIDX[BENCH], true))
    expect(slots()[0]).toEqual({ ...dbSlot, id: BENCH })
  })

  it('a replacement opened in its sheet starts from the shared progression, not from the old exercise’s', () => {
    // The sheet wins on Save, in every routine: opened on the old exercise's linear rule and its
    // 5 kg step, Replace would send those to all of them.
    mount()
    const onPick = openReplace()
    act(() => onPick(EXIDX[BENCH], false))
    const [ex, seeded, onSave, , routine, , , saveLabel, opts] = sheets.exConfigSheet.mock.calls[1]
    expect(ex.id).toBe(BENCH)
    expect(saveLabel).toBe('Replace')
    expect(routine.id).toBe('r1')
    expect(opts).toEqual({ backups: true, slot: 0 })
    expect(seeded).toEqual({ id: BENCH, sg: 'g1', sets: 4, mode: 'reps', weight: 30, note: 'slow', restSec: 120, ...SHARED })
    // nothing replaced until the sheet saves, and then it is the sheet's numbers that go in
    expect(slots()[0]).toEqual(dbSlot)
    act(() => onSave({ sets: 3, mode: 'reps', reps: 10, repsMin: 6, weight: 60, prog: 'double', inc: 5 }))
    expect(slots()[0]).toEqual({ id: BENCH, sg: 'g1', sets: 3, mode: 'reps', reps: 10, repsMin: 6, weight: 60, prog: 'double', inc: 5 })
  })
})
