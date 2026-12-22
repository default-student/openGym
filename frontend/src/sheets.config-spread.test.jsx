// @vitest-environment happy-dom
// The routine editor's exercise sheet can copy the progression it saves to the same exercise in
// other routines (lib/progression-spread.ts, discussions #1561, #2019): a switch, off each time
// the sheet opens, naming the routines it reaches; Save writes the slot and then the copies.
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
const routines = () => useStore.getState().S.routines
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
    useStore.setState(s => ({ S: { ...s.S, unit: 'kg', workouts: [], progDefault: undefined, routines: structuredClone(PLAN) } }))
    document.body.innerHTML = ''
  })
  afterEach(() => { act(() => { mounted.splice(0).forEach(([root, host]) => { root.unmount(); host.remove() }) }) })

  it('offers the copy, off, naming the other routines with the exercise (not a pyramid slot)', () => {
    const { host } = openSlot('la', 0)
    expect(spreadRow(host)).toBeTruthy()
    expect(host.textContent).toContain('Copies the rule, step and rep range to Lower B.')
    expect(host.textContent).not.toContain('to Lower B, Upper')
    expect(spreadRow(host).querySelector('[aria-checked="true"], input:checked')).toBeNull()
  })

  it('left off, Save changes only the slot', () => {
    const { host, onSave } = openSlot('la', 0)
    type(field(host, 'Step (kg)'), '5')
    act(() => button(host, 'Save').click())
    expect(onSave).toHaveBeenCalledOnce()
    expect(slotOf('la', 0).inc).toBe(5)
    expect(slotOf('lb', 1)).toEqual(PLAN[1].ex[1])
    expect(useUI.getState().toastMsg).toBe('')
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
  })

  it('a rule changed on the sheet is the one copied', () => {
    const { host } = openSlot('lb', 1)
    expect(host.textContent).toContain('Copies the rule, step and rep range to Lower A.')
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
  })

  it('a routine without a name is called Routine, in the row and in the toast', () => {
    useStore.getState().update(s => { s.routines[1].name = '' })
    const { host } = openSlot('la', 0)
    expect(host.textContent).toContain('Copies the rule, step and rep range to Routine.')
    type(field(host, 'Step (kg)'), '5')
    toggleSpread(host)
    act(() => button(host, 'Save').click())
    expect(useUI.getState().toastMsg).toBe('Progression copied to Routine.')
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
  })

  it('the same exercise twice in one routine: the other slot there is offered too, the edited one is not', () => {
    useStore.getState().update(s => { s.routines[0].ex.push({ id: '0025', sets: 1, mode: 'reps', reps: 30, weight: 20 }) })
    const { host } = openSlot('la', 0)
    expect(host.textContent).toContain('Copies the rule, step and rep range to Lower A, Lower B.')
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
    expect(host.textContent).toContain('Copies the rule, step and rep range to Lower A, Lower B.')
    toggleSpread(host)
    act(() => button(host, 'Add to routine').click())
    const added = routines()[2].ex.at(-1)
    expect(slotOf('la', 0).prog ?? 'linear').toBe(added.prog ?? 'linear')
    expect(slotOf('la', 0).inc).toBe(added.inc)
    expect(slotOf('lb', 1).inc).toBe(added.inc)
    // Lower A's double progression with its 2.5 kg step gave way to the new slot's linear default
    expect(slotOf('la', 0).prog).toBeUndefined()
    expect('inc' in slotOf('la', 0)).toBe(false)
    // The toast names what changed: not the slot just added (the source), and not Lower B,
    // whose slot already ran the default rule without a step of its own.
    expect(useUI.getState().toastMsg).toBe('Progression copied to Lower A.')
  })
})
