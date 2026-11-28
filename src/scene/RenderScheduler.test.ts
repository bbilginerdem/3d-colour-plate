import { describe, expect, it, vi } from 'vitest'
import { RenderScheduler } from './RenderScheduler'

function createFrameHost() {
  let nextId = 1
  const callbacks = new Map<number, FrameRequestCallback>()
  return {
    callbacks,
    requestFrame: vi.fn((callback: FrameRequestCallback) => {
      const id = nextId
      nextId += 1
      callbacks.set(id, callback)
      return id
    }),
    cancelFrame: vi.fn((id: number) => {
      callbacks.delete(id)
    }),
    flush() {
      const pending = [...callbacks.entries()]
      callbacks.clear()
      pending.forEach(([, callback]) => {
        callback(0)
      })
    },
  }
}

describe('RenderScheduler', () => {
  it('coalesces multiple requests into one frame', () => {
    const host = createFrameHost()
    const render = vi.fn(() => false)
    const scheduler = new RenderScheduler(render, host)

    scheduler.request()
    scheduler.request()
    scheduler.request()

    expect(host.callbacks.size).toBe(1)
    host.flush()
    expect(render).toHaveBeenCalledTimes(1)
    expect(scheduler.pending).toBe(false)
    expect(host.callbacks.size).toBe(0)
  })

  it('does not render again while idle', () => {
    const host = createFrameHost()
    const render = vi.fn(() => false)
    const scheduler = new RenderScheduler(render, host)

    scheduler.request()
    host.flush()
    host.flush()

    expect(render).toHaveBeenCalledTimes(1)
  })

  it('continues only while the renderer requests another frame', () => {
    const host = createFrameHost()
    const render = vi.fn().mockReturnValueOnce(true).mockReturnValue(false)
    const scheduler = new RenderScheduler(render, host)

    scheduler.request()
    host.flush()
    expect(host.callbacks.size).toBe(1)
    host.flush()

    expect(render).toHaveBeenCalledTimes(2)
    expect(host.callbacks.size).toBe(0)
  })

  it('cancels pending work on disposal', () => {
    const host = createFrameHost()
    const render = vi.fn(() => false)
    const scheduler = new RenderScheduler(render, host)

    scheduler.request()
    scheduler.dispose()
    scheduler.request()
    host.flush()

    expect(host.cancelFrame).toHaveBeenCalledTimes(1)
    expect(render).not.toHaveBeenCalled()
  })
})
