import type { CSSProperties } from 'react'
import { accessibleTextColor } from '../core/color'
import type { ColourRole, PlateColor } from '../core/types'

interface AppPreviewProps {
  colors: PlateColor[]
}

export function AppPreview({ colors }: AppPreviewProps) {
  const byRole = (role: ColourRole, fallback: number) =>
    colors.find((color) => color.role === role)?.hex ?? colors[fallback % colors.length].hex
  const primary = byRole('Primary', 1)
  const accent = byRole('Accent', 2)
  const style = {
    '--preview-bg': byRole('Background', 0),
    '--preview-surface': byRole('Secondary', 1),
    '--preview-primary': primary,
    '--preview-accent': accent,
    '--preview-on-primary': accessibleTextColor(primary),
    '--preview-on-accent': accessibleTextColor(accent),
  } as CSSProperties

  return (
    <div className="app-preview" style={style}>
      <div className="preview-window">
        <div className="preview-sidebar">
          <div className="preview-brand">
            <span className="preview-brand-mark" />
            Northstar
          </div>
          <div className="preview-nav active">Overview</div>
          <div className="preview-nav">Projects</div>
          <div className="preview-nav">Library</div>
          <div className="preview-nav">Settings</div>
          <div className="preview-profile">
            <span className="preview-avatar">A</span>
            <span>Alex</span>
          </div>
        </div>
        <div className="preview-main">
          <div className="preview-topbar">
            <div>
              <div className="preview-eyebrow">Workspace</div>
              <div className="preview-title">Good morning, Alex</div>
            </div>
            <button type="button" className="preview-button">
              New project
            </button>
          </div>
          <div className="preview-stats">
            <div className="preview-stat">
              <span>Active projects</span>
              <strong>12</strong>
              <small>+3 this month</small>
            </div>
            <div className="preview-stat accent">
              <span>Colour studies</span>
              <strong>28</strong>
              <small>6 saved today</small>
            </div>
          </div>
          <div className="preview-section-title">Recent work</div>
          <div className="preview-projects">
            <div className="preview-project">
              <div className="preview-project-art first" />
              <strong>Field notes</strong>
              <small>Updated 2h ago</small>
            </div>
            <div className="preview-project">
              <div className="preview-project-art second" />
              <strong>Soft systems</strong>
              <small>Updated yesterday</small>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
