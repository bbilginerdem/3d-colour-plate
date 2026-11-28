import { useCallback, useState } from 'react'
import type { PlateState } from './types'

interface HistoryState {
  past: PlateState[]
  present: PlateState
  future: PlateState[]
}

export function usePlateHistory(initial: PlateState) {
  const [history, setHistory] = useState<HistoryState>({
    past: [],
    present: initial,
    future: [],
  })

  const update = useCallback(
    (updater: PlateState | ((current: PlateState) => PlateState)) => {
      setHistory((current) => {
        const next =
          typeof updater === 'function' ? updater(current.present) : updater
        if (JSON.stringify(next) === JSON.stringify(current.present)) return current
        return {
          past: [...current.past.slice(-59), current.present],
          present: next,
          future: [],
        }
      })
    },
    [],
  )

  const load = useCallback((next: PlateState) => {
    setHistory((current) => ({
      past: [...current.past.slice(-59), current.present],
      present: next,
      future: [],
    }))
  }, [])

  const undo = useCallback(() => {
    setHistory((current) => {
      if (!current.past.length) return current
      return {
        past: current.past.slice(0, -1),
        present: current.past[current.past.length - 1],
        future: [current.present, ...current.future],
      }
    })
  }, [])

  const redo = useCallback(() => {
    setHistory((current) => {
      if (!current.future.length) return current
      return {
        past: [...current.past, current.present],
        present: current.future[0],
        future: current.future.slice(1),
      }
    })
  }, [])

  return {
    state: history.present,
    update,
    load,
    undo,
    redo,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
  }
}
