import { Box, Braces, Move, RotateCw, Sliders } from 'lucide-react'
import { defaultFormula } from '../core/formula'
import { samplerPresets } from '../core/presets'
import {
  createSamplerState,
  getSamplerCurvePoints,
  samplerParamDefinitions,
  samplingDistributions,
} from '../core/sampler'
import type { SamplerKind, SamplerState, SamplerTransform, Vec3 } from '../core/types'
import { constrainSamplerToVolume } from '../core/volume'
import { FormulaControls } from './FormulaControls'

interface SamplerControlsProps {
  sampler: SamplerState
  onChange: (sampler: SamplerState) => void
}

interface VecInputProps {
  label: string
  value: Vec3
  step?: number
  onChange: (value: Vec3) => void
}

function VecInput({ label, value, step = 0.1, onChange }: VecInputProps) {
  return (
    <div className="vec-input">
      <span>{label}</span>
      <div>
        {(['X', 'Y', 'Z'] as const).map((axis, index) => (
          <label key={axis}>
            <span>{axis}</span>
            <input
              aria-label={`${label} ${axis}`}
              type="number"
              step={step}
              value={Number(value[index].toFixed(3))}
              onChange={(event) => {
                const next = [...value] as Vec3
                const parsed = Number(event.target.value)
                next[index] = Number.isFinite(parsed) ? parsed : 0
                onChange(next)
              }}
            />
          </label>
        ))}
      </div>
    </div>
  )
}

function SamplerThumbnail({ kind }: { kind: SamplerKind }) {
  const preset = samplerPresets.find((item) => item.kind === kind)
  if (!preset) return null
  const points = getSamplerCurvePoints(preset.sampler, 64)
  const xs = points.map((point) => point[0])
  const ys = points.map((point) => point[1])
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minY = Math.min(...ys)
  const maxY = Math.max(...ys)
  const scale = Math.min(76 / Math.max(0.001, maxX - minX), 40 / Math.max(0.001, maxY - minY))
  const projected = points.map((point) => {
    const x = 50 + (point[0] - (minX + maxX) / 2) * scale
    const y = 30 - (point[1] - (minY + maxY) / 2) * scale
    return `${x.toFixed(2)},${y.toFixed(2)}`
  })
  return (
    <svg viewBox="0 0 100 60" aria-hidden="true" className="sampler-thumbnail">
      <polyline
        points={projected.join(' ')}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function SamplerControls({ sampler, onChange }: SamplerControlsProps) {
  const selectedPreset = samplerPresets.find((preset) => preset.kind === sampler.kind)
  const definitions = samplerParamDefinitions[sampler.kind]
  const updateTransform = (transform: SamplerTransform) => {
    const next = { ...sampler, transform }
    onChange({
      ...next,
      transform: sampler.field === 'volume' ? constrainSamplerToVolume(next) : transform,
    })
  }
  const selectCustom = () =>
    onChange(
      createSamplerState('custom', {
        field: sampler.field,
        space: sampler.space,
        formula: sampler.formula ?? defaultFormula,
        transform: sampler.transform,
        sampling: sampler.sampling,
        gamutPolicy: sampler.gamutPolicy,
      }),
    )
  const selectPreset = (kind: SamplerKind) => {
    const preset = samplerPresets.find((item) => item.kind === kind)
    if (!preset) return
    const next = createSamplerState(preset.kind, {
      ...preset.sampler,
      field: sampler.field,
      space: sampler.space,
      sampling: {
        ...preset.sampler.sampling,
        count: sampler.sampling.count,
      },
    })
    onChange({
      ...next,
      transform: sampler.field === 'volume' ? constrainSamplerToVolume(next) : next.transform,
    })
  }

  return (
    <section className="sampler-controls" aria-label="Sampler controls" data-tour="shape">
      <div className="sampler-section-heading">
        <div>
          <span className="eyebrow">Parametric sampler</span>
          <h2>Shape library</h2>
        </div>
        <Box size={15} />
      </div>

      <fieldset className="field-mode">
        <legend>3D field</legend>
        <div className="segmented">
          {(['volume', 'graph'] as const).map((field) => (
            <button
              type="button"
              key={field}
              className={sampler.field === field ? 'active' : ''}
              aria-pressed={sampler.field === field}
              onClick={() => {
                const next = { ...sampler, field }
                onChange({
                  ...next,
                  transform:
                    field === 'volume' ? constrainSamplerToVolume(next) : sampler.transform,
                })
              }}
            >
              {field === 'volume' ? 'Colour volume' : 'Parametric graph'}
            </button>
          ))}
        </div>
        <small>
          {sampler.field === 'volume'
            ? 'X is hue, Y is lightness, and Z is chroma. Drag the rigid shape through the volume.'
            : 'Explore sampler geometry in OKLab or OKLCH coordinate space.'}
        </small>
      </fieldset>

      <div className="sampler-preset-grid">
        {samplerPresets.map((preset) => (
          <button
            type="button"
            key={preset.id}
            className={`sampler-preset ${sampler.kind === preset.kind ? 'active' : ''}`}
            onClick={() => selectPreset(preset.kind)}
            title={preset.description}
          >
            <SamplerThumbnail kind={preset.kind} />
            <span>{preset.name}</span>
          </button>
        ))}
        <button
          type="button"
          className={`sampler-preset custom ${sampler.kind === 'custom' ? 'active' : ''}`}
          onClick={selectCustom}
          title="Define X, Y, and Z with a validated formula."
        >
          <Braces size={22} />
          <span>Custom formula</span>
        </button>
      </div>
      {selectedPreset && <p className="sampler-intent">{selectedPreset.description}</p>}
      {sampler.kind === 'custom' && <FormulaControls sampler={sampler} onChange={onChange} />}

      <div className="sampler-subsection">
        <div className="sampler-subheading">
          <Sliders size={13} />
          <span>Parameters</span>
        </div>
        {sampler.field === 'graph' && (
          <label className="select-control">
            <span>Coordinate space</span>
            <select
              value={sampler.space}
              onChange={(event) =>
                onChange({ ...sampler, space: event.target.value as SamplerState['space'] })
              }
            >
              <option value="oklab">OKLab — x=a, y=b, z=L</option>
              <option value="oklch">OKLCH — x=C, y=h, z=L</option>
            </select>
          </label>
        )}
        <fieldset className="gamut-policy">
          <legend>Gamut mapping</legend>
          <div className="segmented">
            {(['css', 'clip'] as const).map((policy) => (
              <button
                type="button"
                key={policy}
                className={sampler.gamutPolicy === policy ? 'active' : ''}
                aria-pressed={sampler.gamutPolicy === policy}
                onClick={() => onChange({ ...sampler, gamutPolicy: policy })}
              >
                {policy === 'css' ? 'CSS' : 'Clip'}
              </button>
            ))}
          </div>
          <small>
            {sampler.gamutPolicy === 'css'
              ? 'Preserves hue relationships while reducing chroma.'
              : 'Clips RGB channels directly for harder colour boundaries.'}
          </small>
        </fieldset>
        <div className="param-inputs">
          {Object.entries(definitions).map(([key, definition]) => (
            <label key={key}>
              <span>{key}</span>
              <input
                aria-label={`Sampler parameter ${key}`}
                type="number"
                min={definition.min}
                max={definition.max}
                step={definition.step}
                value={sampler.params[key]}
                onChange={(event) => {
                  const value = Number(event.target.value)
                  if (!Number.isFinite(value)) return
                  onChange({
                    ...sampler,
                    params: { ...sampler.params, [key]: value },
                  })
                }}
              />
            </label>
          ))}
        </div>
      </div>

      <div className="sampler-subsection">
        <div className="sampler-subheading">
          <Move size={13} />
          <span>Transform</span>
        </div>
        <VecInput
          label="Position"
          value={sampler.transform.position}
          onChange={(position) => updateTransform({ ...sampler.transform, position })}
        />
        <VecInput
          label="Rotation"
          value={sampler.transform.rotation}
          step={1}
          onChange={(rotation) => updateTransform({ ...sampler.transform, rotation })}
        />
        <label className="scale-input">
          <span>Scale</span>
          <input
            aria-label="Sampler scale"
            type="number"
            min={0.1}
            max={4}
            step={0.1}
            value={sampler.transform.scale}
            onChange={(event) => {
              const scale = Number(event.target.value)
              if (Number.isFinite(scale)) {
                updateTransform({ ...sampler.transform, scale: Math.max(0.1, scale) })
              }
            }}
          />
        </label>
      </div>

      <div className="sampler-subsection">
        <div className="sampler-subheading">
          <RotateCw size={13} />
          <span>Sampling</span>
        </div>
        <label className="select-control">
          <span>Distribution</span>
          <select
            value={sampler.sampling.distribution}
            onChange={(event) =>
              onChange({
                ...sampler,
                sampling: {
                  ...sampler.sampling,
                  distribution: event.target.value as SamplerState['sampling']['distribution'],
                },
              })
            }
          >
            {samplingDistributions.map((distribution) => (
              <option key={distribution} value={distribution}>
                {distribution === 'arc-length' ? 'Arc length' : 'Uniform t'}
              </option>
            ))}
          </select>
        </label>
        <label className="phase-input">
          <span>Phase</span>
          <input
            aria-label="Sampling phase"
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={sampler.sampling.phase}
            onChange={(event) =>
              onChange({
                ...sampler,
                sampling: {
                  ...sampler.sampling,
                  phase: Number(event.target.value),
                },
              })
            }
          />
          <output>{sampler.sampling.phase.toFixed(2)}</output>
        </label>
      </div>
    </section>
  )
}
