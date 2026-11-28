import { useCallback, useRef, useState } from 'react'
import {
  commitPlateTransaction,
  createPlateHistory,
  loadPlateHistory,
  type PlateHistoryState,
  redoPlateHistory,
  undoPlateHistory,
  updatePlateHistory,
} from './core/history'
import type { PlateState } from './core/types'

export function usePlateHistory(initial: PlateState) {
  const [history, setHistory] = useState<PlateHistoryState>(() => createPlateHistory(initial))
  const presentRef = useRef(initial)
  const transactionRef = useRef<PlateState | null>(null)
  presentRef.current = history.present

  const update = useCallback(
    (
      updater: PlateState | ((current: PlateState) => PlateState),
      options: { history?: boolean } = {},
    ) => {
      setHistory((current) => {
        const next = typeof updater === 'function' ? updater(current.present) : updater
        return updatePlateHistory(current, next, options.history ?? true)
      })
    },
    [],
  )

  const replace = useCallback((next: PlateState) => {
    transactionRef.current = null
    presentRef.current = next
    setHistory(createPlateHistory(next))
  }, [])

  const load = useCallback((next: PlateState) => {
    transactionRef.current = null
    setHistory((current) => loadPlateHistory(current, next))
  }, [])

  const beginTransaction = useCallback(() => {
    transactionRef.current = presentRef.current
  }, [])

  const commitTransaction = useCallback(() => {
    const transactionStart = transactionRef.current
    if (!transactionStart) return
    transactionRef.current = null
    setHistory((current) => commitPlateTransaction(current, transactionStart))
  }, [])

  const cancelTransaction = useCallback(() => {
    transactionRef.current = null
  }, [])

  const undo = useCallback(() => {
    transactionRef.current = null
    setHistory(undoPlateHistory)
  }, [])

  const redo = useCallback(() => {
    transactionRef.current = null
    setHistory(redoPlateHistory)
  }, [])

  return {
    state: history.present,
    update,
    replace,
    load,
    beginTransaction,
    commitTransaction,
    cancelTransaction,
    undo,
    redo,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
  }
}
