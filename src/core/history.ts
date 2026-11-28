import type { PlateState } from './types'

export interface PlateHistoryState {
  past: PlateState[]
  present: PlateState
  future: PlateState[]
}

export function createPlateHistory(initial: PlateState): PlateHistoryState {
  return { past: [], present: initial, future: [] }
}

export function updatePlateHistory(
  history: PlateHistoryState,
  next: PlateState,
  record = true,
): PlateHistoryState {
  if (JSON.stringify(next) === JSON.stringify(history.present)) return history
  if (!record) return { ...history, present: next, future: [] }
  return {
    past: [...history.past.slice(-59), history.present],
    present: next,
    future: [],
  }
}

export function commitPlateTransaction(
  history: PlateHistoryState,
  transactionStart: PlateState,
): PlateHistoryState {
  if (JSON.stringify(transactionStart) === JSON.stringify(history.present)) {
    return history
  }
  return {
    past: [...history.past.slice(-59), transactionStart],
    present: history.present,
    future: [],
  }
}

export function loadPlateHistory(history: PlateHistoryState, next: PlateState): PlateHistoryState {
  return {
    past: [...history.past.slice(-59), history.present],
    present: next,
    future: [],
  }
}

export function undoPlateHistory(history: PlateHistoryState): PlateHistoryState {
  if (!history.past.length) return history
  return {
    past: history.past.slice(0, -1),
    present: history.past[history.past.length - 1],
    future: [history.present, ...history.future],
  }
}

export function redoPlateHistory(history: PlateHistoryState): PlateHistoryState {
  if (!history.future.length) return history
  return {
    past: [...history.past, history.present],
    present: history.future[0],
    future: history.future.slice(1),
  }
}
