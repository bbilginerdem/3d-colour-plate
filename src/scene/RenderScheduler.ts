export type FrameRequest = (callback: FrameRequestCallback) => number
export type FrameCancel = (handle: number) => void
export type FrameRequestCallback = (time: number) => void

export interface RenderSchedulerOptions {
  requestFrame?: FrameRequest
  cancelFrame?: FrameCancel
}

export class RenderScheduler {
  private frameId: number | null = null
  private disposed = false
  private readonly requestFrame: FrameRequest
  private readonly cancelFrame: FrameCancel
  private readonly render: () => boolean | void

  constructor(render: () => boolean | void, options: RenderSchedulerOptions = {}) {
    this.render = render
    this.requestFrame =
      options.requestFrame ??
      ((callback) => window.requestAnimationFrame(callback))
    this.cancelFrame =
      options.cancelFrame ??
      ((handle) => window.cancelAnimationFrame(handle))
  }

  private readonly runFrame: FrameRequestCallback = () => {
    this.frameId = null
    if (this.disposed) return
    const shouldContinue = this.render()
    if (shouldContinue && !this.disposed) this.request()
  }

  request() {
    if (this.disposed || this.frameId !== null) return
    this.frameId = this.requestFrame(this.runFrame)
  }

  cancel() {
    if (this.frameId === null) return
    this.cancelFrame(this.frameId)
    this.frameId = null
  }

  dispose() {
    this.disposed = true
    this.cancel()
  }

  get pending() {
    return this.frameId !== null
  }
}
