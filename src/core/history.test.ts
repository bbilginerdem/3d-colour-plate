import { describe, expect, it } from 'vitest'
import {
  commitPlateTransaction,
  createPlateHistory,
  redoPlateHistory,
  undoPlateHistory,
  updatePlateHistory,
} from './history'
import { createDefaultPlate } from './plate'

describe('plate history transactions', () => {
  it('coalesces transient drag updates into one undo entry', () => {
    const initial = createDefaultPlate()
    let history = createPlateHistory(initial)
    const transactionStart = history.present
    history = updatePlateHistory(history, { ...history.present, name: 'During drag' }, false)
    history = updatePlateHistory(history, { ...history.present, name: 'Drag complete' }, false)
    expect(history.past).toHaveLength(0)
    history = commitPlateTransaction(history, transactionStart)
    expect(history.past).toHaveLength(1)
    expect(history.past[0]).toBe(initial)
    expect(undoPlateHistory(history).present).toBe(initial)
  })

  it('does not create history for a no-op transaction', () => {
    const initial = createDefaultPlate()
    const history = commitPlateTransaction(createPlateHistory(initial), initial)
    expect(history.past).toHaveLength(0)
  })

  it('keeps normal updates and redo behaviour intact', () => {
    const initial = createDefaultPlate()
    const changed = { ...initial, name: 'Changed' }
    let history = updatePlateHistory(createPlateHistory(initial), changed)
    history = undoPlateHistory(history)
    expect(history.present).toBe(initial)
    history = redoPlateHistory(history)
    expect(history.present).toBe(changed)
  })
})
