import { roleNames } from '../plate'
import { textColorFor } from '../color'
import type { ColourRole, PlateColor } from '../types'

interface PalettePanelProps {
  colors: PlateColor[]
  onRoleChange: (index: number, role: ColourRole) => void
}

export function PalettePanel({ colors, onRoleChange }: PalettePanelProps) {
  return (
    <div className="palette-panel">
      {colors.map((color, index) => (
        <div className="colour-card" key={`${color.hex}-${index}`}>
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
              onChange={(event) =>
                onRoleChange(index, event.target.value as ColourRole)
              }
            >
              {roleNames.map((role) => (
                <option value={role} key={role}>
                  {role}
                </option>
              ))}
            </select>
            <code>{color.hex.toUpperCase()}</code>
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
