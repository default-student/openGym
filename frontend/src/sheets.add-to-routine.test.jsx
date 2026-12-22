// @vitest-environment happy-dom
// "Add to my plan" on an exercise's page (#1466): tick one routine or several, then one settings
// sheet, and the same sets, reps and weight land in each.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createRoot } from 'react-dom/client'
import { useStore } from './store/useStore.js'
import { useUI } from './store/useUI.js'
import { addToRoutineSheet } from './sheets.jsx'
import { setNav } from './lib/nav.js'
import { EXDB } from './lib/exercises.ts'
import { bindUI } from './components/ui.jsx'

const mounted = []
const ex = EXDB.find(e => e.bp !== 'cardio')
function renderTop() {
  const sheet = useUI.getState().sheets.at(-1)
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(sheet.render(() => useUI.getState().closeSheet(sheet.id))))
  return host
}
const button = (host, label) => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === label)
const row = (host, name) => [...host.querySelectorAll('.item')].find(r => r.querySelector('.tt')?.textContent === name)
const routine = (id, name) => ({ id, name, emoji: null, ex: [] })

describe('Add to my plan, several routines at once', () => {
  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    setNav(() => {})
    bindUI(useUI)
    useUI.setState({ sheets: [], toastMsg: '' })
    useStore.setState(s => ({ S: { ...s.S, workouts: [], active: null, routines: [routine('a', 'Push'), routine('b', 'Pull'), routine('c', 'Legs')] } }))
    document.body.innerHTML = ''
  })
  afterEach(() => { act(() => { mounted.splice(0).forEach(root => root.unmount()) }) })

  it('ticks routines, asks for the sets once and adds the same slot to each', () => {
    addToRoutineSheet(ex)
    const host = renderTop()
    expect(button(host, 'Next').disabled).toBe(true)
    act(() => { row(host, 'Legs').click() })
    act(() => { row(host, 'Push').click() })
    expect(row(host, 'Legs').getAttribute('aria-checked')).toBe('true')
    expect(row(host, 'Pull').getAttribute('aria-checked')).toBe('false')
    act(() => { button(host, 'Next').click() })
    // the picker closed, the one settings sheet is up
    expect(useUI.getState().sheets.length).toBe(1)
    const cfgHost = renderTop()
    act(() => { button(cfgHost, 'Add to routine').click() })
    const rs = useStore.getState().S.routines
    expect(rs.map(r => r.ex.map(x => x.id))).toEqual([[ex.id], [], [ex.id]])
    expect(rs[0].ex[0]).toEqual(rs[2].ex[0])
    expect(useUI.getState().toastMsg).toContain('Push, Legs')
  })

  it('keeps Next pinned to the bottom of the sheet, so a long routine list does not hide it (#1967)', () => {
    addToRoutineSheet(ex)
    const host = renderTop()
    expect(button(host, 'Next').parentElement.className).toBe('mk-foot')
  })

  it('an exercise that keeps one progression in every routine opens with it, and each new slot runs it', () => {
    // lib/progression-spread.ts: the choice is S.progShared, the sheet starts from a slot already planned
    const planned = { id: ex.id, sets: 4, mode: 'reps', reps: 12, repsMin: 8, weight: 30, prog: 'double', inc: 1.25 }
    useStore.setState(s => ({ S: { ...s.S, progShared: { [ex.id]: true }, routines: [{ ...routine('a', 'Push'), ex: [planned] }, routine('b', 'Pull'), routine('c', 'Legs')] } }))
    addToRoutineSheet(ex)
    const host = renderTop()
    act(() => { row(host, 'Pull').click() })
    act(() => { row(host, 'Legs').click() })
    act(() => { button(host, 'Next').click() })
    const cfgHost = renderTop()
    const ruleRow = [...cfgHost.querySelectorAll('.lrow')].find(r => r.querySelector('.lrow-t')?.textContent === 'Rule')
    expect(ruleRow.textContent).toContain('Double progression')
    act(() => { button(cfgHost, 'Add to routine').click() })
    const rs = useStore.getState().S.routines
    expect(rs[0].ex).toEqual([planned])
    for (const r of [rs[1], rs[2]]) expect(r.ex[0]).toMatchObject({ id: ex.id, prog: 'double', inc: 1.25, reps: 12, repsMin: 8 })
  })

  // The sheet here shows no switch, and no routine editor is around it. For an exercise that keeps
  // one progression in every routine the sheet still wins: what it saves goes to the slots the
  // exercise already has, as it does from the routine editor (sheets.jsx ExConfig saveAs).
  const planned = { id: ex.id, sets: 4, mode: 'reps', reps: 12, repsMin: 8, weight: 30, prog: 'double', inc: 1.25 }
  const sharePlanned = () => useStore.setState(s => ({ S: { ...s.S, unit: 'kg', progDefault: undefined, progShared: { [ex.id]: true }, routines: [{ ...routine('a', 'Push'), ex: [{ ...planned }] }, routine('b', 'Pull'), routine('c', 'Legs')] } }))
  const lrow = (host, title) => [...host.querySelectorAll('.lrow')].find(r => r.querySelector('.lrow-t')?.textContent === title)
  const pickRule = (host, label) => {
    act(() => { lrow(host, 'Rule').click() })
    const picker = renderTop()
    act(() => { [...picker.querySelectorAll('button.lrow')].find(el => el.querySelector('.lrow-t')?.textContent === label).click() })
  }

  it('a rule changed on the sheet of a shared exercise goes to the slots it already has, and to each new one', () => {
    sharePlanned()
    addToRoutineSheet(ex)
    const host = renderTop()
    act(() => { row(host, 'Pull').click() })
    act(() => { row(host, 'Legs').click() })
    act(() => { button(host, 'Next').click() })
    const cfgHost = renderTop()
    expect(lrow(cfgHost, 'Use in other routines too')).toBeUndefined()
    pickRule(cfgHost, 'Linear progression')
    act(() => { button(cfgHost, 'Add to routine').click() })
    const rs = useStore.getState().S.routines
    // Push keeps its own sets and weight; linear has no rep range, so its floor goes with the rule
    expect(rs[0].ex).toEqual([{ id: ex.id, sets: 4, mode: 'reps', reps: 12, weight: 30, prog: 'linear', inc: 1.25 }])
    for (const r of [rs[1], rs[2]]) {
      expect(r.ex[0]).toMatchObject({ id: ex.id, prog: 'linear', inc: 1.25, reps: 12 })
      expect('repsMin' in r.ex[0]).toBe(false)
    }
    expect(useUI.getState().toastMsg).toBe('Progression copied to Push.')
    // no switch on this sheet: the choice stays as it was
    expect(useStore.getState().S.progShared).toEqual({ [ex.id]: true })
  })

  it('a slot left to the profile’s rule on a sheet without a routine gets that rule written out, everywhere', () => {
    // Several routines ticked: the sheet has no routine to follow and shows the profile's rule.
    sharePlanned()
    useStore.setState(s => ({ S: { ...s.S, progDefault: 'greyskull', routines: s.S.routines.map(r => (r.id === 'c' ? { ...r, prog: 'double' } : r)) } }))
    addToRoutineSheet(ex)
    const host = renderTop()
    act(() => { row(host, 'Pull').click() })
    act(() => { row(host, 'Legs').click() })
    act(() => { button(host, 'Next').click() })
    const cfgHost = renderTop()
    pickRule(cfgHost, 'Follow the routine (Greyskull LP)')
    act(() => { button(cfgHost, 'Add to routine').click() })
    const rs = useStore.getState().S.routines
    // Legs follows double itself: left to follow, its new slot would have run another rule than the rest
    for (const r of rs) expect(r.ex[0].prog).toBe('greyskull')
  })

  it('New routine: the slot that starts it sends its progression to the others too', () => {
    sharePlanned()
    addToRoutineSheet(ex)
    const host = renderTop()
    act(() => { row(host, 'New routine').click() })
    const cfgHost = renderTop()
    expect(lrow(cfgHost, 'Rule').textContent).toContain('Double progression')
    pickRule(cfgHost, 'Linear progression')
    act(() => { button(cfgHost, 'Add to routine').click() })
    const rs = useStore.getState().S.routines
    expect(rs).toHaveLength(4)
    expect(rs[3].ex[0]).toMatchObject({ id: ex.id, prog: 'linear', inc: 1.25 })
    expect(rs[0].ex[0]).toEqual({ id: ex.id, sets: 4, mode: 'reps', reps: 12, weight: 30, prog: 'linear', inc: 1.25 })
  })

  it('an exercise that is not shared is added as it always was: nothing is copied', () => {
    sharePlanned()
    useStore.setState(s => ({ S: { ...s.S, progShared: {} } }))
    addToRoutineSheet(ex)
    const host = renderTop()
    act(() => { row(host, 'Pull').click() })
    act(() => { button(host, 'Next').click() })
    const cfgHost = renderTop()
    act(() => { button(cfgHost, 'Add to routine').click() })
    const rs = useStore.getState().S.routines
    expect(rs[0].ex).toEqual([planned])
    expect(rs[1].ex[0].prog).toBeUndefined()
    expect(useStore.getState().S.progShared).toEqual({})
    expect(useUI.getState().toastMsg).toContain('Pull')
  })

  it('a second tap unticks a routine', () => {
    addToRoutineSheet(ex)
    const host = renderTop()
    act(() => { row(host, 'Pull').click() })
    act(() => { row(host, 'Pull').click() })
    expect(button(host, 'Next').disabled).toBe(true)
  })
})
