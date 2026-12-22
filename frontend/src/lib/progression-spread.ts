// One progression for an exercise wherever it is planned (discussions #1561, #2019). The rule and
// its numbers live on each routine slot, so a lift in three routines was set up three times and
// drifted apart. The exercise sheet in the routine editor can copy what it saves to every other
// slot of the same exercise: rule, step, rep range, deload, rest floor, training max and set
// ceiling. No new data model and no link between the slots: it is a copy, made once on Save.
// Sets, weight, warm-ups, rests, back-off sets and notes stay each slot's own. What the copy
// leaves behind is a slot the sheet itself could have saved: no rep floor under a rule without a
// range, no ceiling below the working reps.

import { modeOf, isPerSide } from './history.ts'
import { isPyramid } from './pyramid.js'
import { normalizeRepRange } from './rep-range.js'
import { policyFor } from './progression.ts'
import type { Routine } from '../types/model.ts'

type Slot = Record<string, unknown> & { id?: string }

/** The slot fields that make up a progression and are copied as they are. */
export const SPREAD_KEYS: readonly string[] = [
  'prog', 'inc', 'deloadFactor', 'restMin',
  'tm', 'tmU', 'tmInc', 'accPct', 'intSets', 'intReps', 'intPct', 'intWins',
  'setsMax',
]

// The rules that climb a rep range (`repsMin`..`reps`), so the range is part of the rule there.
const CLIMBS_RANGE = ['double', 'steady', 'triple', 'accumulation']

export type SpreadTarget = { rid: string, name: string, index: number }

// A slot takes the copy when it plans the same exercise the same way: reps to reps, time to time,
// both sides at once or one at a time alike (a per-side slot counts the reps of both sides, so
// its range means half of what the same numbers mean elsewhere), and not as a pyramid (never
// progressed).
const takesCopy = (slot: Slot, exId: string, mode: string, perSide: boolean): boolean =>
  !!slot && slot.id === exId && modeOf(slot) === mode && isPerSide(slot) === perSide && !isPyramid(slot)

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

/**
 * Copy the progression of `source` (a slot as saved, in the profile's unit) onto every other slot
 * of the same exercise in `routines`, in place (the store's draft). `sourceRoutine` is the routine
 * the source belongs to, `fallback` the profile's rule (progression.ts profileRule).
 *
 * A source that follows its routine's rule gives each target the rule it actually runs: left to
 * follow its own routine where that comes to the same rule, written out where it does not. A rule
 * without a rep range takes the target's rep floor away, as the sheet does; a set ceiling at or
 * below a target's sets is left off, and a bodyweight rep ceiling never ends up below the reps.
 * Returns the slots it changed: one that already said all of this is left as it is.
 */
export function spreadProgression(routines: Routine[] | null | undefined, exId: string, source: Slot, sourceRoutine: Pick<Routine, 'prog'> | null | undefined, fallback: string, skip?: { rid: string, index: number } | null): SpreadTarget[] {
  const mode = modeOf({ ...source, id: exId })
  const perSide = isPerSide(source)
  const rule = policyFor({ ...source, id: exId }, sourceRoutine, mode, fallback)
  const changed: SpreadTarget[] = []
  for (const r of routines || []) {
    const list = (r.ex || []) as Slot[]
    list.forEach((slot, index) => {
      if (skip && skip.rid === r.id && skip.index === index) return
      if (!takesCopy(slot, exId, mode, perSide)) return
      const next: Slot = { ...slot }
      for (const key of SPREAD_KEYS) delete next[key]
      for (const key of SPREAD_KEYS) if (key !== 'prog' && source[key] != null) next[key] = source[key]
      if (source.prog) next.prog = source.prog
      else if (policyFor({ id: exId, mode }, r, mode, fallback) !== rule) next.prog = rule
      if (mode === 'reps') {
        if (CLIMBS_RANGE.includes(rule)) Object.assign(next, normalizeRepRange(source.reps, source.repsMin, perSide ? 2 : 1))
        else delete next.repsMin
        // The target's own bodyweight ceiling (sheet: "Top of the range") stays at or above its reps.
        if (Number(next.repsMax) > 0 && Number(next.repsMax) < Number(next.reps)) next.repsMax = next.reps
      }
      if (!(Number(next.setsMax) > (Math.round(Number(next.sets)) || 1))) delete next.setsMax
      // Greyskull's last set to failure comes with the rule when it is picked on the sheet; it
      // comes along here too, unless the target chose its own sets to failure.
      if (rule === 'greyskull' && source.lastToFailure === true && next.lastToFailure == null && next.failureSets == null) next.lastToFailure = true
      if (sameSlot(slot, next)) return
      list[index] = next
      changed.push({ rid: r.id, name: r.name, index })
    })
  }
  return changed
}
