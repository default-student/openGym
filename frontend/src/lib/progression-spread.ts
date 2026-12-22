// One progression for an exercise wherever it is planned (discussions #1561, #2019). The rule and
// its numbers live on each routine slot, so a lift in three routines was set up three times and
// drifted apart. An exercise can be marked as shared: `S.progShared[exId] === true`, a lasting
// choice set by the switch on the exercise sheet in the routine editor and kept until it is
// switched off there. What is shared: rule, step, rep range, deload, rest floor, training max and
// set ceiling. Sets, weight, warm-ups, rests, back-off sets and notes stay each slot's own.
//
// The slots stay the source of truth. The flag only says "keep them the same": nothing reads a
// progression from anywhere but the slot, so the watch apps, the API's coach and an older app
// keep reading plain slot fields and need to know nothing about the flag.
//
// Nothing copies by itself. A copy is made only where it is plain which slot the others are to
// follow:
//   - the exercise sheet on Save (sheets.jsx ExConfig saveAs, spreadProgression): what the sheet
//     saved goes to every other slot of the exercise, on every save, changed or not;
//   - a slot made in the routine editor without the sheet, by the picker's "+" or a quick replace
//     (views/RoutineEdit.jsx, adoptShared): it takes the progression the other slots have. The
//     sheet of a new slot, and of a replacement, opens showing that progression too (seedShared,
//     adoptShared), so a Save there sends on what the other routines run unless it is changed.
// Everything else that writes the plan is not covered: the Coach, an import, a programme, the
// finish screen's offers, a merge of two exercises, an older app version, the API and the MCP's
// routine tools. Telling from the plan before and after which slot was edited is a guess, and the
// guess was wrong in ordinary use (a replaced or merged exercise landing above a slot of the
// shared one, a routine's own rule changed), each time overwriting every routine. A slot they
// leave different stays different until that exercise's sheet is saved the next time, which
// brings every slot back into line.
//
// The rule is written out on every slot a copy writes. A slot without a `prog` of its own follows
// its routine's rule, or the profile's, and would change with either: shared slots would then run
// different rules without anyone having touched them.
//
// A copy into another routine rewrites that routine's exercise list, and a routine's exercise list
// syncs as one field (lib/sync-merge.ts). An edit made to that routine on another device at the
// same time can then be lost on merge, exactly as if the routine had been edited here by hand.
//
// What a copy leaves behind is a slot the sheet itself could have saved: no rep floor under a rule
// without a range, no ceiling below the working reps.

import { modeOf, isPerSide } from './history.ts'
import { isPyramid } from './pyramid.js'
import { normalizeRepRange } from './rep-range.js'
import { policyFor, POLICIES_FOR } from './progression.ts'
import type { Routine } from '../types/model.ts'

type Slot = Record<string, unknown> & { id?: string }
type RuleOf = Pick<Routine, 'prog'> | null | undefined

const isMap = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** The slot fields that make up a progression and are copied as they are. */
export const SPREAD_KEYS: readonly string[] = [
  'prog', 'inc', 'deloadFactor', 'restMin',
  'tm', 'tmU', 'tmInc', 'accPct', 'intSets', 'intReps', 'intPct', 'intWins',
  'setsMax',
]

// The rules that climb a rep range (`repsMin`..`reps`), so the range is part of the rule there.
const CLIMBS_RANGE = ['double', 'steady', 'triple', 'accumulation']

export type SpreadTarget = { rid: string, name: string, index: number }

/** Whether `exId` keeps one progression in every routine: only an entry that is exactly true. */
export const isProgShared = (map: unknown, exId: string): boolean => isMap(map) && map[exId] === true

/** S.progShared with the choice for `exId`, as a new map: the entry set, or taken away when off. */
export function withProgShared(map: unknown, exId: string, on: unknown): Record<string, true> {
  const out = { ...(isMap(map) ? map : {}) } as Record<string, true>
  if (on) out[exId] = true
  else delete out[exId]
  return out
}

// Only a mode with a rule to pick has a progression to share: reps and time. A cardio or distance
// slot has none, and the sheet saves none of these fields there.
const hasRules = (mode: string): boolean => (POLICIES_FOR[mode] || []).length > 1

// A slot that names a rule its mode does not have is no source for a copy: a reps slot switched
// to time on the sheet keeps its old rule and step (the sheet leaves them on the slot), and sent
// on they would switch the progression of the exercise's holds off and give them a step in kg.
const ownRuleFits = (slot: Slot, mode: string): boolean => !slot.prog || (POLICIES_FOR[mode] || []).includes(slot.prog as string)

// A slot takes the copy when it plans the same exercise the same way: reps to reps, time to time,
// both sides at once or one at a time alike (a per-side slot counts the reps of both sides, so
// its range means half of what the same numbers mean elsewhere), and not as a pyramid (never
// progressed).
const takesCopy = (slot: Slot, exId: string, mode: string, perSide: boolean): boolean =>
  !!slot && slot.id === exId && hasRules(mode) && modeOf(slot) === mode && isPerSide(slot) === perSide && !isPyramid(slot)

// The same fields with the same values, whatever order they are in.
const sameSlot = (a: Slot, b: Slot): boolean => {
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every(k => k in b && JSON.stringify(a[k]) === JSON.stringify(b[k]))
}

/**
 * Every slot of `exId` in `routines` the copy would reach, in routine order. `perSide` is whether
 * the slot being edited counts one side at a time. `skip` leaves out that slot (its routine id
 * and index); a slot not yet in the routine skips nothing.
 */
export function spreadTargets(routines: Routine[] | null | undefined, exId: string, mode: string, skip?: { rid: string, index: number } | null, perSide = false): SpreadTarget[] {
  const out: SpreadTarget[] = []
  for (const r of routines || []) {
    (r.ex || []).forEach((slot, index) => {
      if (skip && skip.rid === r.id && skip.index === index) return
      if (takesCopy(slot as Slot, exId, mode, perSide)) out.push({ rid: r.id, name: r.name, index })
    })
  }
  return out
}

/**
 * The routines named once each, in order: "Lower A, Lower B". A routine without a name (an import,
 * another client) goes by `unnamed`.
 */
export const spreadNames = (targets: SpreadTarget[], unnamed = ''): string[] => [...new Set(targets.map(x => x.name || unnamed))]

// `slot` (in `routine`) with the progression of `source` on it, as a new object. `rule`, `mode`
// and `perSide` are the source's: the rule it runs and how it is planned. `fallback` is the
// profile's rule, for the rule the slot ran until now.
//
// The rule is always written out, also where the slot's routine or the profile says the same
// today: a shared slot must not change its rule when one of those does (the header says why). A
// rule without a rep range takes the slot's rep floor away, as the sheet does; a set ceiling at or
// below the slot's sets is left off, and a bodyweight rep ceiling never ends up below the reps.
function carry(slot: Slot, routine: RuleOf, source: Slot, rule: string, mode: string, perSide: boolean, fallback: string): Slot {
  const ran = policyFor(slot, routine, mode, fallback)
  const next: Slot = { ...slot }
  for (const key of SPREAD_KEYS) delete next[key]
  for (const key of SPREAD_KEYS) if (key !== 'prog' && source[key] != null) next[key] = source[key]
  next.prog = rule
  if (mode === 'reps') {
    if (CLIMBS_RANGE.includes(rule)) Object.assign(next, normalizeRepRange(source.reps, source.repsMin, perSide ? 2 : 1))
    else delete next.repsMin
    // The target's own bodyweight ceiling (sheet: "Top of the range") stays at or above its reps.
    // The sheet saves none below them either, so this takes no choice of the slot's away, however
    // often the copy is made.
    if (Number(next.repsMax) > 0 && Number(next.repsMax) < Number(next.reps)) next.repsMax = next.reps
  }
  // A source that already does as many sets as the slot's ceiling cannot say that ceiling itself:
  // the sheet saves none at or below the sets. Its having none is then no word against the slot's,
  // which stays. Without this a shared lift lost its ceiling in every routine each time the slot
  // that had reached it was saved.
  if (rule === 'triple' && source.setsMax == null && Number(slot.setsMax) > 0 && (Math.round(Number(source.sets)) || 1) >= Number(slot.setsMax)) next.setsMax = slot.setsMax
  if (!(Number(next.setsMax) > (Math.round(Number(next.sets)) || 1))) delete next.setsMax
  // Greyskull's last set to failure comes with the rule when it is picked on the sheet, and it
  // comes along here the same way: only onto a slot that takes up the rule with this copy, and
  // not where the slot chose its own sets to failure. A slot already running Greyskull without it
  // was told so by its lifter, and a copy made on every save must not switch it back on each time.
  if (rule === 'greyskull' && ran !== 'greyskull' && source.lastToFailure === true && next.lastToFailure == null && next.failureSets == null) next.lastToFailure = true
  return next
}

/**
 * Copy the progression of `source` (a slot as saved, in the profile's unit) onto every slot of the
 * same exercise in `routines` that is planned the same way, in place (the store's draft). The
 * exercise is one that keeps one progression in every routine: the sheet calls this when it saves
 * such a slot (sheets.jsx saveAs). `sourceRoutine` is the routine the source belongs to (none:
 * the source follows the profile's rule), `fallback` the profile's rule (progression.ts
 * profileRule). `skip` leaves one slot out. Without it the saved slot is written too, which
 * changes nothing on it but the rule, written out where it had none. What a slot is left with is
 * `carry` above.
 * Returns the slots it changed: one that already said all of this is left as it is.
 */
export function spreadProgression(routines: Routine[] | null | undefined, exId: string, source: Slot, sourceRoutine: RuleOf, fallback: string, skip?: { rid: string, index: number } | null): SpreadTarget[] {
  const mode = modeOf({ ...source, id: exId })
  if (!ownRuleFits(source, mode)) return []
  const perSide = isPerSide(source)
  const rule = policyFor({ ...source, id: exId }, sourceRoutine, mode, fallback)
  const changed: SpreadTarget[] = []
  for (const r of routines || []) {
    const list = (r.ex || []) as Slot[]
    list.forEach((slot, index) => {
      if (skip && skip.rid === r.id && skip.index === index) return
      if (!takesCopy(slot, exId, mode, perSide)) return
      const next = carry(slot, r, source, rule, mode, perSide, fallback)
      if (sameSlot(slot, next)) return
      list[index] = next
      changed.push({ rid: r.id, name: r.name, index })
    })
  }
  return changed
}

/**
 * The first slot of `exId` in `routines` a copy can be taken from (not a pyramid), with its
 * routine. With `mode` and `perSide` given, the first one planned that way. `skip` leaves one
 * slot out (its routine id and index): the slot that is looking for a source. Null without one.
 */
export function sharedSource(routines: Routine[] | null | undefined, exId: string, mode?: string | null, perSide?: boolean | null, skip?: { rid: string, index: number } | null): { slot: Slot, routine: Routine } | null {
  for (const routine of routines || []) {
    const list = ((routine && routine.ex) || []) as Slot[]
    for (let index = 0; index < list.length; index++) {
      const slot = list[index]
      if (!slot || slot.id !== exId || isPyramid(slot) || !ownRuleFits(slot, modeOf(slot))) continue
      if (skip && skip.rid === routine.id && skip.index === index) continue
      if (mode != null && modeOf(slot) !== mode) continue
      if (perSide != null && isPerSide(slot) !== perSide) continue
      return { slot, routine }
    }
  }
  return null
}

/**
 * A slot of a shared exercise that is made without the sheet takes the progression the other
 * slots have: the routine editor's "+" in the picker and its quick replace, and the slot a
 * replacement's sheet is about to open on, which would otherwise show the replaced exercise's
 * rule and send that to every routine on Save (views/RoutineEdit.jsx). `slot` is the new slot
 * with its id, `routine` the one it goes into, `fallback` the profile's rule. `skip` is the
 * slot's own place when it is in `routines` already, so it is not taken for its own source.
 * Returns a new slot with the progression of the first slot planned the same way on it, the rule
 * written out (`carry`). Returns `slot` itself when there is nothing to take: the exercise is
 * not shared (`shared`, S.progShared), the slot is a pyramid or in a mode without rules, no other
 * slot is planned that way, or the slot says it all already.
 */
export function adoptShared(routines: Routine[] | null | undefined, shared: unknown, slot: Slot, routine: RuleOf, fallback: string, skip?: { rid: string, index: number } | null): Slot {
  const exId = slot && slot.id
  if (typeof exId !== 'string' || !isProgShared(shared, exId) || isPyramid(slot)) return slot
  const mode = modeOf(slot)
  if (!hasRules(mode)) return slot
  const perSide = isPerSide(slot)
  const from = sharedSource(routines, exId, mode, perSide, skip)
  if (!from) return slot
  const next = carry(slot, routine, from.slot, policyFor(from.slot, from.routine, mode, fallback), mode, perSide, fallback)
  return sameSlot(slot, next) ? slot : next
}

/**
 * What a new slot of a shared exercise starts from, for the sheet to show before it is saved:
 * `cfg` (the slot's own start, without its id) with the shared progression on it (adoptShared),
 * so the sheet opens on the rule the other slots run, as the slot's own. What is then saved on
 * the sheet is what counts, for this slot and the others. `routine` is the one it is going into,
 * when that is known. Null when there is nothing to take: the start then stays as it is.
 */
export function seedShared(routines: Routine[] | null | undefined, shared: unknown, exId: string, cfg: Slot | null | undefined, routine: RuleOf, fallback: string): Slot | null {
  const start: Slot = { ...cfg, id: exId }
  const next = adoptShared(routines, shared, start, routine, fallback)
  if (next === start) return null
  const { id: _id, ...seed } = next
  return seed
}
