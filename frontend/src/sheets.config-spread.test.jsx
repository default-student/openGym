// @vitest-environment happy-dom
// The routine editor's exercise sheet can keep an exercise's progression the same in every routine
// (lib/progression-spread.ts, discussions #1561, #2019): a switch naming the routines it reaches,
// which is the exercise's own lasting choice (S.progShared). Save writes the slot, the choice and
// the copies. The store copies nothing by itself: while the choice is on, the sheet wins, and
// every save of it sends what it saved to the other slots, changed on the sheet or not.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { EXDB } from './lib/exercises.ts'
import { mergeSlotEdit } from './lib/slot-edit.ts'
import { useStore } from './store/useStore.js'
import { useUI } from './store/useUI.js'
import { exConfigSheet } from './sheets.jsx'
import { bindUI } from './components/ui.jsx'

const bench = EXDB.find(e => e.id === '0025')   // barbell bench press
const mounted = []
function render(sheet) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push([root, host])
  act(() => root.render(sheet.render(() => useUI.getState().closeSheet(sheet.id))))
  return host
}
const rowNamed = (host, title) => [...host.querySelectorAll('.lrow')].find(r => r.querySelector('.lrow-t')?.textContent === title)
const pick = (host, rowTitle, label) => {
  act(() => rowNamed(host, rowTitle).click())
  const picker = render(useUI.getState().sheets.at(-1))
  act(() => [...picker.querySelectorAll('button.lrow')].find(el => el.querySelector('.lrow-t')?.textContent === label).click())
}
const field = (host, label) => [...host.querySelectorAll('.stp-w')].filter(w => w.querySelector('.stp-l')?.textContent === label).at(-1)?.querySelector('input.num')
function type(el, value) {
  act(() => {
    Object.getOwnPropertyDescriptor(el.constructor.prototype, 'value').set.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const button = (host, label) => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === label)
const SPREAD = 'Use in other routines too'
const spreadRow = host => rowNamed(host, SPREAD)
const toggleSpread = host => act(() => spreadRow(host).querySelector('button, [role=switch], input[type=checkbox]').click())
const spreadOn = host => !!spreadRow(host).querySelector('[aria-checked="true"], input:checked')
const routines = () => useStore.getState().S.routines
const shared = () => useStore.getState().S.progShared
const SUB = 'Stays on. The rule, step and rep range then apply in '
const slotOf = (rid, i) => routines().find(r => r.id === rid).ex[i]

// What the routine editor does with a saved slot (views/RoutineEdit.jsx openEx).
const openSlot = (rid, i, routine = routines().find(r => r.id === rid)) => {
  const onSave = vi.fn(cfg => useStore.getState().update(s => {
    const list = s.routines.find(r => r.id === rid).ex
    list[i] = { ...mergeSlotEdit(list[i], cfg), id: list[i].id }
  }))
  exConfigSheet(bench, routine.ex[i], onSave, () => {}, routine, null, () => {}, undefined, { backups: true, slot: i })
  return { host: render(useUI.getState().sheets.at(-1)), onSave }
}

const PLAN = [
  { id: 'la', name: 'Lower A', ex: [{ id: '0025', sets: 2, mode: 'reps', reps: 20, repsMin: 15, weight: 40, prog: 'double', inc: 2.5 }] },
  { id: 'lb', name: 'Lower B', ex: [{ id: '0043', sets: 3, mode: 'reps', reps: 8, weight: 80 }, { id: '0025', sets: 2, mode: 'reps', reps: 16, weight: 45, restSec: 90, note: 'slow' }] },
  { id: 'up', name: 'Upper', ex: [{ id: '0025', sets: 3, mode: 'reps', reps: 8, pyramid: [10, 8, 6] }] },
]

describe('exercise settings: copy the progression to other routines', () => {
  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    bindUI(useUI)
    useUI.setState({ sheets: [], toastMsg: '' })
    useStore.setState(s => ({ S: { ...s.S, unit: 'kg', workouts: [], progDefault: undefined, progShared: {}, routines: structuredClone(PLAN) } }))
    document.body.innerHTML = ''
  })
  afterEach(() => { act(() => { mounted.splice(0).forEach(([root, host]) => { root.unmount(); host.remove() }) }) })

  it('offers the copy, off, naming the other routines with the exercise (not a pyramid slot)', () => {
    const { host } = openSlot('la', 0)
    expect(spreadRow(host)).toBeTruthy()
    expect(host.textContent).toContain(SUB + 'Lower B too. Sets, weight and rests stay as they are there.')
    expect(host.textContent).not.toContain('Lower B, Upper')
    expect(spreadOn(host)).toBe(false)
  })

  it('left off, Save changes only the slot', () => {
    const { host, onSave } = openSlot('la', 0)
    type(field(host, 'Step (kg)'), '5')
    act(() => button(host, 'Save').click())
    expect(onSave).toHaveBeenCalledOnce()
    expect(slotOf('la', 0).inc).toBe(5)
    expect(slotOf('lb', 1)).toEqual(PLAN[1].ex[1])
    expect(useUI.getState().toastMsg).toBe('')
    expect(shared()).toEqual({})
  })

  it('switched on, Save copies rule, step and range and keeps the other slot’s own plan', () => {
    const { host } = openSlot('la', 0)
    type(field(host, 'Step (kg)'), '5')
    toggleSpread(host)
    act(() => button(host, 'Save').click())
    expect(slotOf('la', 0)).toMatchObject({ prog: 'double', inc: 5, reps: 20, repsMin: 15 })
    expect(slotOf('lb', 1)).toEqual({ id: '0025', sets: 2, mode: 'reps', reps: 20, repsMin: 15, weight: 45, restSec: 90, note: 'slow', prog: 'double', inc: 5 })
    // other exercises and the pyramid slot are left alone
    expect(slotOf('lb', 0)).toEqual(PLAN[1].ex[0])
    expect(slotOf('up', 0)).toEqual(PLAN[2].ex[0])
    expect(useUI.getState().toastMsg).toBe('Progression copied to Lower B.')
    // and the choice is kept for the exercise
    expect(shared()).toEqual({ '0025': true })
  })

  it('nothing is stored before Save: the switch is part of the sheet’s draft', () => {
    const { host } = openSlot('la', 0)
    toggleSpread(host)
    expect(spreadOn(host)).toBe(true)
    expect(shared()).toEqual({})
    expect(slotOf('lb', 1)).toEqual(PLAN[1].ex[1])
  })

  it('the switch opens with the choice as it is stored, from either routine', () => {
    useStore.getState().update(s => { s.progShared = { '0025': true } })
    expect(spreadOn(openSlot('la', 0).host)).toBe(true)
    expect(spreadOn(openSlot('lb', 1).host)).toBe(true)
  })

  it('switched on and saved, it is on when the sheet opens again, and an edit in the other routine reaches this one', () => {
    const first = openSlot('la', 0)
    toggleSpread(first.host)
    act(() => button(first.host, 'Save').click())
    useUI.setState({ toastMsg: '' })
    const again = openSlot('lb', 1)
    expect(spreadOn(again.host)).toBe(true)
    type(field(again.host, 'Step (kg)'), '7.5')
    type(field(again.host, 'Reps from'), '10')
    act(() => button(again.host, 'Save').click())
    expect(slotOf('lb', 1)).toMatchObject({ prog: 'double', inc: 7.5, reps: 20, repsMin: 10 })
    expect(slotOf('la', 0)).toEqual({ id: '0025', sets: 2, mode: 'reps', reps: 20, repsMin: 10, weight: 40, prog: 'double', inc: 7.5 })
    expect(shared()).toEqual({ '0025': true })
    expect(useUI.getState().toastMsg).toBe('Progression copied to Lower A.')
  })

  it('kept on with every slot in line already, a save that changes only the slot’s own plan writes nothing elsewhere', () => {
    // Only because Lower B says the same already: the copy is made on every save (the next test).
    useStore.getState().update(s => { s.progShared = { '0025': true }; Object.assign(s.routines[1].ex[1], { prog: 'double', inc: 2.5, reps: 20, repsMin: 15 }) })
    const lb = routines()[1]
    const { host } = openSlot('la', 0)
    type(field(host, 'Sets'), '5')
    act(() => button(host, 'Save').click())
    expect(slotOf('la', 0).sets).toBe(5)
    // its stamp included: the routine does not count as edited for a sync
    expect(routines()[1]).toEqual(lb)
    expect(useUI.getState().toastMsg).toBe('')
  })

  it('kept on, a save that changes no progression still brings a slot that differs into line: the sheet wins', () => {
    // Lower B differs, as the Coach, an import or an older app would leave it. Nothing copies it
    // back by itself; the next save of the exercise's sheet does, whatever was changed on it.
    useStore.getState().update(s => { s.progShared = { '0025': true } })
    expect(slotOf('lb', 1)).toEqual(PLAN[1].ex[1])
    const { host } = openSlot('la', 0)
    type(field(host, 'Sets'), '5')
    act(() => button(host, 'Save').click())
    expect(slotOf('la', 0)).toEqual({ ...PLAN[0].ex[0], sets: 5 })
    expect(slotOf('lb', 1)).toEqual({ id: '0025', sets: 2, mode: 'reps', reps: 20, repsMin: 15, weight: 45, restSec: 90, note: 'slow', prog: 'double', inc: 2.5 })
    expect(useUI.getState().toastMsg).toBe('Progression copied to Lower B.')
    // and so does a save with nothing changed at all, from the other side
    useStore.getState().update(s => { s.routines[0].ex[0].inc = 10 })
    useUI.setState({ toastMsg: '' })
    const again = openSlot('lb', 1)
    act(() => button(again.host, 'Save').click())
    expect(slotOf('la', 0)).toEqual({ ...PLAN[0].ex[0], sets: 5, inc: 2.5 })
    expect(useUI.getState().toastMsg).toBe('Progression copied to Lower A.')
  })

  it('switched off, Save forgets the choice and that save stays in its own routine', () => {
    useStore.getState().update(s => { s.progShared = { '0025': true, '0043': true } })
    const { host } = openSlot('la', 0)
    type(field(host, 'Step (kg)'), '5')
    toggleSpread(host)
    expect(spreadOn(host)).toBe(false)
    // still stored until Save
    expect(shared()).toEqual({ '0025': true, '0043': true })
    act(() => button(host, 'Save').click())
    expect(shared()).toEqual({ '0043': true })
    expect(slotOf('la', 0).inc).toBe(5)
    expect(slotOf('lb', 1)).toEqual(PLAN[1].ex[1])
    expect(useUI.getState().toastMsg).toBe('')
    // and it stays off: a later edit is that slot's own again
    const again = openSlot('la', 0)
    expect(spreadOn(again.host)).toBe(false)
    type(field(again.host, 'Step (kg)'), '10')
    act(() => button(again.host, 'Save').click())
    expect(slotOf('la', 0).inc).toBe(10)
    expect(slotOf('lb', 1)).toEqual(PLAN[1].ex[1])
  })

  it('the store alone copies nothing: a slot of a shared exercise changed outside the sheet leaves the others alone', () => {
    // What the Coach, an import or a programme does. Which slot the others are to follow is only
    // plain on the sheet, so update() does not guess (lib/progression-spread.ts).
    useStore.getState().update(s => { s.progShared = { '0025': true } })
    const lb = routines()[1]
    useStore.getState().update(s => {
      Object.assign(s.routines[0].ex[0], { prog: 'linear', inc: 10 })
      s.routines.push({ id: 'new', name: 'Pull', ex: [{ id: '0025', sets: 3, mode: 'reps', reps: 10, weight: 20 }] })
    })
    expect(slotOf('la', 0)).toMatchObject({ prog: 'linear', inc: 10 })
    // Lower B untouched, its stamp included
    expect(routines()[1]).toEqual(lb)
    expect(slotOf('lb', 1)).toEqual(PLAN[1].ex[1])
    expect(slotOf('new', 0)).toEqual({ id: '0025', sets: 3, mode: 'reps', reps: 10, weight: 20 })
    expect(slotOf('up', 0)).toEqual(PLAN[2].ex[0])
  })

  it('a slot that has reached the set ceiling carries none, and the others keep theirs', () => {
    // Lower B already does the four sets Lower A climbs to, so it takes no ceiling. Saved itself,
    // it has none to copy, which must not take Lower A's away.
    useStore.getState().update(s => {
      Object.assign(s.routines[0].ex[0], { prog: 'triple', setsMax: 4 })
      s.routines[1].ex[1].sets = 4
    })
    const { host } = openSlot('la', 0)
    toggleSpread(host)
    act(() => button(host, 'Save').click())
    expect(slotOf('la', 0)).toEqual({ id: '0025', sets: 2, mode: 'reps', reps: 20, repsMin: 15, weight: 40, prog: 'triple', inc: 2.5, setsMax: 4 })
    expect(slotOf('lb', 1)).toEqual({ id: '0025', sets: 4, mode: 'reps', reps: 20, repsMin: 15, weight: 45, restSec: 90, note: 'slow', prog: 'triple', inc: 2.5 })
    // and an edit of Lower B, kept shared, leaves Lower A its ceiling too
    const again = openSlot('lb', 1)
    type(field(again.host, 'Step (kg)'), '5')
    act(() => button(again.host, 'Save').click())
    expect(slotOf('la', 0)).toEqual({ id: '0025', sets: 2, mode: 'reps', reps: 20, repsMin: 15, weight: 40, prog: 'triple', inc: 5, setsMax: 4 })
  })

  it('a rule changed on the sheet is the one copied', () => {
    const { host } = openSlot('lb', 1)
    expect(host.textContent).toContain(SUB + 'Lower A too.')
    pick(host, 'Rule', 'Linear progression')
    toggleSpread(host)
    act(() => button(host, 'Save').click())
    expect(slotOf('lb', 1).prog).toBe('linear')
    // linear has no rep range: the floor goes, as it does when the sheet saves that slot itself
    expect(slotOf('la', 0)).toEqual({ id: '0025', sets: 2, mode: 'reps', reps: 20, weight: 40, prog: 'linear' })
  })

  it('slots that already say the same are left alone: no toast, no write', () => {
    useStore.getState().update(s => { Object.assign(s.routines[1].ex[1], { prog: 'double', inc: 2.5, reps: 20, repsMin: 15 }) })
    const before = routines()
    const { host } = openSlot('la', 0)
    toggleSpread(host)
    act(() => button(host, 'Save').click())
    expect(useUI.getState().toastMsg).toBe('')
    // its stamp included: the routine does not count as edited for a sync
    expect(routines()[1]).toEqual(before[1])
    // the choice is kept all the same
    expect(shared()).toEqual({ '0025': true })
  })

  it('a routine without a name is called Routine, in the row and in the toast', () => {
    useStore.getState().update(s => { s.routines[1].name = '' })
    const { host } = openSlot('la', 0)
    expect(host.textContent).toContain(SUB + 'Routine too.')
    type(field(host, 'Step (kg)'), '5')
    toggleSpread(host)
    act(() => button(host, 'Save').click())
    expect(useUI.getState().toastMsg).toBe('Progression copied to Routine.')
  })

  it('a slot that followed its routine for the rule has it written out with the copy, the saved one too', () => {
    // Left to follow, the slots would run different rules as soon as one routine's rule, or the
    // profile's, was changed.
    useStore.getState().update(s => {
      s.routines[0].ex[0] = { id: '0025', sets: 2, mode: 'reps', reps: 20, weight: 40 }
      s.routines[1].ex[1] = { id: '0025', sets: 2, mode: 'reps', reps: 16, weight: 45 }
    })
    const { host } = openSlot('la', 0)
    expect(rowNamed(host, 'Rule').textContent).toContain('Follow the routine (Linear progression)')
    toggleSpread(host)
    act(() => button(host, 'Save').click())
    expect(slotOf('la', 0)).toEqual({ id: '0025', sets: 2, mode: 'reps', reps: 20, weight: 40, prog: 'linear' })
    expect(slotOf('lb', 1)).toEqual({ id: '0025', sets: 2, mode: 'reps', reps: 16, weight: 45, prog: 'linear' })
    // the saved slot's rule is written in the same change as the copy: both routines carry its stamp
    expect(routines()[0]._ts).toBe(routines()[1]._ts)
    // the routine's rule changing later takes neither slot along, and the sheet shows the rule as the slot's own
    useStore.getState().update(s => { s.routines[0].prog = 'double'; s.progDefault = 'greyskull' })
    const again = openSlot('la', 0)
    expect(rowNamed(again.host, 'Rule').textContent).toContain('Linear progression')
    expect(rowNamed(again.host, 'Rule').textContent).not.toContain('Follow the routine')
    expect(field(again.host, 'Reps from')).toBeUndefined()
  })

  it('a replacement saved from its sheet copies like any other save', () => {
    // What the routine editor's Replace does (views/RoutineEdit.jsx replace): the sheet opens on
    // the slot the new exercise is going into, and saving puts it there.
    useStore.getState().update(s => { s.progShared = { '0025': true }; s.routines[2].ex.push({ id: '0043', sets: 3, mode: 'reps', reps: 8, weight: 80 }) })
    const routine = routines()[2]
    const start = { id: '0025', sets: 3, mode: 'reps', reps: 20, repsMin: 15, weight: 80, prog: 'double', inc: 2.5 }
    const onSave = cfg => useStore.getState().update(s => { s.routines[2].ex[1] = { ...mergeSlotEdit(start, cfg), id: '0025' } })
    exConfigSheet(bench, start, onSave, null, routine, null, null, 'Replace', { backups: true, slot: 1 })
    const host = render(useUI.getState().sheets.at(-1))
    expect(spreadOn(host)).toBe(true)
    type(field(host, 'Step (kg)'), '5')
    act(() => button(host, 'Replace').click())
    expect(slotOf('up', 1)).toMatchObject({ id: '0025', prog: 'double', inc: 5, reps: 20, repsMin: 15 })
    expect(slotOf('la', 0)).toEqual({ ...PLAN[0].ex[0], inc: 5 })
    expect(slotOf('lb', 1)).toMatchObject({ prog: 'double', inc: 5, reps: 20, repsMin: 15, weight: 45, note: 'slow' })
    expect(useUI.getState().toastMsg).toBe('Progression copied to Lower A, Lower B.')
  })

  it('a save that did not land copies nothing', () => {
    // What a replace does when a sync changed the slot under the open sheet (RoutineEdit commit).
    const routine = routines()[0]
    exConfigSheet(bench, routine.ex[0], vi.fn(), null, routine, null, null, 'Replace', { backups: true, slot: 0 })
    const host = render(useUI.getState().sheets.at(-1))
    useStore.getState().update(s => { s.routines[0].ex[0] = { id: '0043', sets: 3, mode: 'reps', reps: 8, weight: 80 } })
    type(field(host, 'Step (kg)'), '5')
    toggleSpread(host)
    act(() => button(host, 'Replace').click())
    expect(slotOf('lb', 1)).toEqual(PLAN[1].ex[1])
    expect(useUI.getState().toastMsg).toBe('')
    // nor is the choice remembered for a save that never happened
    expect(shared()).toEqual({})
  })

  it('a save that did not land does not forget the choice either', () => {
    useStore.getState().update(s => { s.progShared = { '0025': true } })
    const routine = routines()[0]
    exConfigSheet(bench, routine.ex[0], vi.fn(), null, routine, null, null, 'Replace', { backups: true, slot: 0 })
    const host = render(useUI.getState().sheets.at(-1))
    useStore.getState().update(s => { s.routines[0].ex[0] = { id: '0043', sets: 3, mode: 'reps', reps: 8, weight: 80 } })
    toggleSpread(host)
    act(() => button(host, 'Replace').click())
    expect(shared()).toEqual({ '0025': true })
  })

  it('the same exercise twice in one routine: the other slot there is offered too, the edited one is not', () => {
    useStore.getState().update(s => { s.routines[0].ex.push({ id: '0025', sets: 1, mode: 'reps', reps: 30, weight: 20 }) })
    const { host } = openSlot('la', 0)
    expect(host.textContent).toContain(SUB + 'Lower A, Lower B too.')
    toggleSpread(host)
    act(() => button(host, 'Save').click())
    expect(slotOf('la', 1)).toMatchObject({ prog: 'double', inc: 2.5, reps: 20, repsMin: 15, sets: 1, weight: 20 })
  })

  it('not offered when the exercise is in no other routine', () => {
    useStore.setState(s => ({ S: { ...s.S, routines: [structuredClone(PLAN[0])] } }))
    const { host } = openSlot('la', 0)
    expect(spreadRow(host)).toBeUndefined()
  })

  it('not offered outside the routine editor (a workout’s settings, a picker)', () => {
    const routine = routines()[0]
    exConfigSheet(bench, routine.ex[0], vi.fn(), null, routine)
    const host = render(useUI.getState().sheets.at(-1))
    expect(spreadRow(host)).toBeUndefined()
  })

  it('not offered on a pyramid slot', () => {
    const { host } = openSlot('up', 0)
    expect(spreadRow(host)).toBeUndefined()
  })

  it('a new slot being added offers the copy to every routine that already has the exercise', () => {
    const routine = routines()[2]
    const onSave = vi.fn(cfg => useStore.getState().update(s => { s.routines[2].ex.push({ id: '0025', ...cfg }) }))
    exConfigSheet(bench, null, onSave, null, routine, null, null, undefined, { backups: true })
    const host = render(useUI.getState().sheets.at(-1))
    expect(host.textContent).toContain(SUB + 'Lower A, Lower B too.')
    toggleSpread(host)
    act(() => button(host, 'Add to routine').click())
    const added = routines()[2].ex.at(-1)
    // Lower A's double progression with its 2.5 kg step gave way to the new slot's linear default,
    // written out on all three: none of them follows its routine for the rule any more
    expect(added.prog).toBe('linear')
    expect(slotOf('la', 0)).toEqual({ id: '0025', sets: 2, mode: 'reps', reps: 20, weight: 40, prog: 'linear' })
    expect(slotOf('lb', 1)).toEqual({ ...PLAN[1].ex[1], prog: 'linear' })
    expect('inc' in added).toBe(false)
    // The toast names the slots that were there, not the one just added (the source). Lower B
    // ran linear already, by following the profile: it is named for the rule written out on it.
    expect(useUI.getState().toastMsg).toBe('Progression copied to Lower A, Lower B.')
    expect(shared()).toEqual({ '0025': true })
  })

  // What the routine editor's Add does (views/RoutineEdit.jsx addExercise).
  const openAdd = (rid, opts = { backups: true }) => {
    const routine = rid ? routines().find(r => r.id === rid) : null
    const onSave = vi.fn(cfg => useStore.getState().update(s => { s.routines.find(r => r.id === (rid || 'lb')).ex.push({ id: '0025', ...cfg }) }))
    exConfigSheet(bench, null, onSave, null, routine, null, null, undefined, opts)
    return { host: render(useUI.getState().sheets.at(-1)), onSave }
  }
  const shareBench = () => useStore.getState().update(s => {
    s.progShared = { '0025': true }
    Object.assign(s.routines[1].ex[1], { prog: 'double', inc: 2.5, reps: 20, repsMin: 15 })
  })

  it('a new slot of a shared exercise opens with the shared rule, step and range, and the switch on', () => {
    shareBench()
    const { host } = openAdd('up')
    expect(rowNamed(host, 'Rule').textContent).toContain('Double progression')
    expect(field(host, 'Step (kg)').value).toBe('2.5')
    expect(field(host, 'Reps from').value).toBe('15')
    expect(field(host, 'Reps up to').value).toBe('20')
    expect(spreadOn(host)).toBe(true)
    const la = slotOf('la', 0), lb = slotOf('lb', 1)
    act(() => button(host, 'Add to routine').click())
    expect(routines()[2].ex.at(-1)).toMatchObject({ id: '0025', prog: 'double', inc: 2.5, reps: 20, repsMin: 15 })
    // the others already said so: nothing copied, nothing announced
    expect(slotOf('la', 0)).toEqual(la)
    expect(slotOf('lb', 1)).toEqual(lb)
    expect(useUI.getState().toastMsg).toBe('')
  })

  it('an exercise that is not shared opens a new slot as it always did', () => {
    const { host } = openAdd('up')
    expect(rowNamed(host, 'Rule').textContent).not.toContain('Double progression')
    expect(field(host, 'Reps from')).toBeUndefined()
  })

  it('what is changed on a new slot’s sheet goes to the other routines: the sheet’s numbers count', () => {
    shareBench()
    const { host } = openAdd('up')
    type(field(host, 'Step (kg)'), '5')
    act(() => button(host, 'Add to routine').click())
    expect(routines()[2].ex.at(-1)).toMatchObject({ prog: 'double', inc: 5, reps: 20, repsMin: 15 })
    expect(slotOf('la', 0)).toMatchObject({ prog: 'double', inc: 5, reps: 20, repsMin: 15, sets: 2, weight: 40 })
    expect(slotOf('lb', 1)).toMatchObject({ prog: 'double', inc: 5, reps: 20, repsMin: 15, weight: 45, restSec: 90, note: 'slow' })
    expect(useUI.getState().toastMsg).toBe('Progression copied to Lower A, Lower B.')
  })

  it('added with the switch turned off, the new slot keeps its own numbers and the choice is forgotten', () => {
    shareBench()
    const { host } = openAdd('up')
    type(field(host, 'Step (kg)'), '5')
    toggleSpread(host)
    act(() => button(host, 'Add to routine').click())
    expect(shared()).toEqual({})
    expect(routines()[2].ex.at(-1).inc).toBe(5)
    expect(slotOf('la', 0).inc).toBe(2.5)
    expect(slotOf('lb', 1).inc).toBe(2.5)
  })

  it('a sheet without the switch (Add to my plan on an exercise’s page) shows the shared progression, and what it saves goes to every slot', () => {
    shareBench()
    // one routine picked, or several (then no routine is passed): sheets.jsx AddToRoutine
    for (const [rid, step] of [['lb', '5'], [null, '7.5']]) {
      useUI.setState({ sheets: [], toastMsg: '' })
      const { host } = openAdd(rid, {})
      expect(spreadRow(host)).toBeUndefined()
      expect(rowNamed(host, 'Rule').textContent).toContain('Double progression')
      expect(field(host, 'Reps up to').value).toBe('20')
      // a step typed here: the sheet wins, for the new slot and for the ones that were there
      type(field(host, 'Step (kg)'), step)
      act(() => button(host, 'Add to routine').click())
      expect(routines()[1].ex.at(-1)).toMatchObject({ id: '0025', prog: 'double', inc: Number(step), reps: 20, repsMin: 15 })
      expect(slotOf('la', 0)).toEqual({ ...PLAN[0].ex[0], inc: Number(step) })
      expect(slotOf('lb', 1)).toMatchObject({ prog: 'double', inc: Number(step), restSec: 90, note: 'slow' })
      expect(useUI.getState().toastMsg).toBe('Progression copied to Lower A, Lower B.')
    }
    // without the row the choice is neither set nor taken away
    expect(shared()).toEqual({ '0025': true })
  })

  it('a sheet without the switch copies nothing for an exercise that is not shared, and does not make it one', () => {
    const { host } = openAdd('lb', {})
    type(field(host, 'Step (kg)'), '5')
    act(() => button(host, 'Add to routine').click())
    expect(routines()[1].ex.at(-1).inc).toBe(5)
    expect(slotOf('la', 0)).toEqual(PLAN[0].ex[0])
    expect(slotOf('lb', 1)).toEqual(PLAN[1].ex[1])
    expect(shared()).toEqual({})
    expect(useUI.getState().toastMsg).toBe('')
  })

  it('a sheet without the switch that adds nothing to the plan copies nothing (a workout’s settings)', () => {
    shareBench()
    const routine = routines()[0]
    const onSave = vi.fn()
    exConfigSheet(bench, routine.ex[0], onSave, null, routine)
    const host = render(useUI.getState().sheets.at(-1))
    type(field(host, 'Step (kg)'), '5')
    act(() => button(host, 'Save').click())
    expect(onSave).toHaveBeenCalledOnce()
    expect(slotOf('lb', 1).inc).toBe(2.5)
    expect(shared()).toEqual({ '0025': true })
  })
})
