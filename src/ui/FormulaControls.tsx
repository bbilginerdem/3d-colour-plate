import { Braces } from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  compileFormula,
  defaultFormula,
  type FormulaSet,
  presetFormulas,
  validateFormulaSet,
} from '../core/formula'
import type { SamplerState } from '../core/types'

interface FormulaControlsProps {
  sampler: SamplerState
  onChange: (sampler: SamplerState) => void
}

type FormulaAxis = keyof FormulaSet
type FormulaErrors = Partial<Record<FormulaAxis | 'set', string>>

const axes: FormulaAxis[] = ['x', 'y', 'z']

export function FormulaControls({ sampler, onChange }: FormulaControlsProps) {
  const [drafts, setDrafts] = useState<FormulaSet>(sampler.formula ?? defaultFormula)
  const [errors, setErrors] = useState<FormulaErrors>({})
  const [nodeCount, setNodeCount] = useState(0)

  useEffect(() => {
    const formula = sampler.formula ?? defaultFormula
    setDrafts(formula)
    try {
      setNodeCount(validateFormulaSet(formula).nodeCount)
      setErrors({})
    } catch {
      setNodeCount(0)
    }
  }, [sampler.formula])

  const validateAndCommit = (next: FormulaSet) => {
    const nextErrors: FormulaErrors = {}
    let totalNodes = 0
    axes.forEach((axis) => {
      try {
        totalNodes += compileFormula(next[axis]).nodeCount
      } catch (error) {
        nextErrors[axis] = error instanceof Error ? error.message : 'Invalid formula.'
      }
    })
    if (Object.keys(nextErrors).length === 0) {
      try {
        const validated = validateFormulaSet(next)
        totalNodes = validated.nodeCount
        setErrors({})
        setNodeCount(totalNodes)
        onChange({ ...sampler, formula: validated.formula })
        return
      } catch (error) {
        nextErrors.set = error instanceof Error ? error.message : 'Invalid formula set.'
      }
    }
    setErrors(nextErrors)
    setNodeCount(totalNodes)
  }

  const updateAxis = (axis: FormulaAxis, value: string) => {
    const next = { ...drafts, [axis]: value }
    setDrafts(next)
    validateAndCommit(next)
  }

  const loadPreset = (id: string) => {
    const preset = presetFormulas.find((item) => item.id === id)
    if (!preset) return
    setDrafts(preset.formula)
    validateAndCommit(preset.formula)
  }

  return (
    <div className="formula-controls">
      <div className="sampler-subheading">
        <Braces size={13} />
        <span>Custom formula</span>
        <output className={nodeCount > 200 ? 'invalid' : ''}>{nodeCount}/200 nodes</output>
      </div>
      <label className="select-control">
        <span>Preset formula</span>
        <select value="" onChange={(event) => loadPreset(event.target.value)}>
          <option value="">Load a shape approximation…</option>
          {presetFormulas.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {preset.name}
            </option>
          ))}
        </select>
      </label>
      <div className="formula-inputs">
        {axes.map((axis) => (
          <label key={axis}>
            <span>{axis.toUpperCase()}(t)</span>
            <input
              aria-label={`Formula ${axis.toUpperCase()}`}
              type="text"
              value={drafts[axis]}
              maxLength={500}
              spellCheck={false}
              autoComplete="off"
              aria-invalid={Boolean(errors[axis] || errors.set)}
              onChange={(event) => updateAxis(axis, event.target.value)}
            />
            {errors[axis] && <small className="formula-error">{errors[axis]}</small>}
          </label>
        ))}
      </div>
      {errors.set && <p className="formula-error formula-set-error">{errors.set}</p>}
      <p className="formula-help">
        Available: t, pi, tau, sin, cos, abs, sqrt, pow, min, max, clamp, mix. Invalid edits keep
        the last valid curve.
      </p>
    </div>
  )
}
