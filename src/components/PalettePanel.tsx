import { AlertTriangle } from 'lucide-react'
import { textColorFor } from '../core/color'
import { roleNames } from '../core/plate'
import type { ColourRole, PlateColor } from '../core/types'

interface PalettePanelProps {
  colors: PlateColor[]
  onRoleChange: (index: number, role: ColourRole) => void
}

export function PalettePanel({ colors, onRoleChange }: PalettePanelProps) {
  return (
    <div className="palette-panel">
      {colors.map((color, index) => (
        <div className="colour-card" key={color.id}>
          <div
            className="colour-swatch"
            style={{
              background: color.hex,
              color: textColorFor(color.oklch[0]),
            }}
          >
            <span>{String(index + 1).padStart(2, '0')}</span>
          </div>
          <div className="colour-card-body">
            <select
              aria-label={`Role for colour ${index + 1}`}
              value={color.role}
              onChange={(event) => onRoleChange(index, event.target.value as ColourRole)}
            >
              {roleNames.map((role) => (
                <option value={role} key={role}>
                  {role}
                </option>
              ))}
            </select>
            <code>{color.hex.toUpperCase()}</code>
            {color.corrected && (
              <span
                className="gamut-badge"
                title={`Raw OKLCH(${color.rawOklch.map((value) => value.toFixed(2)).join(', ')}) → mapped OKLCH(${color.mappedOklch.map((value) => value.toFixed(2)).join(', ')})`}
              >
                <AlertTriangle size={9} />
                Gamut corrected
              </span>
            )}
            <small>
              L {color.oklch[0].toFixed(2)} · C {color.oklch[1].toFixed(2)} · H{' '}
              {color.oklch[2].toFixed(0)}
            </small>
          </div>
        </div>
      ))}
    </div>
  )
}
