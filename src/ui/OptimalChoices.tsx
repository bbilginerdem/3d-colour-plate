import { Sparkles } from 'lucide-react'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import {
  type OptimalChoice,
  type PaletteScoreParts,
  scorePlateColors,
  suggestOptimalChoices,
} from '../core/harmony'
import type { PlateColor, PlateState } from '../core/types'

interface OptimalChoicesProps {
  state: PlateState
  colors: PlateColor[]
  onApply: (choice: OptimalChoice) => void
}

const partLabels: Array<[keyof PaletteScoreParts, string, string]> = [
  ['hue', 'Hue fit', 'How closely the hues follow the detected harmony method.'],
  ['lightness', 'Lightness', 'Tonal range and evenness of the lightness steps.'],
  ['chroma', 'Chroma', 'Consistency and presence of chroma across the palette.'],
  ['distinct', 'Separation', 'Distance between the two most similar colours.'],
  ['gamut', 'Gamut', 'Share of colours that display without gamut correction.'],
]

const percent = (value: number) => Math.round(value * 100)

/** Inputs the suggestions depend on. Placement is left out so applying one keeps the list. */
function searchSignature(state: PlateState) {
  const { sampler } = state
  return JSON.stringify(
    state.workspace === '2d'
      ? ['2d', state.colorCount, state.hue, state.chroma, state.lightness]
      : [
          '3d',
          state.hue,
          state.chroma,
          state.lightness,
          sampler.kind,
          sampler.field,
          sampler.space,
          sampler.params,
          sampler.formula,
          sampler.sampling,
          sampler.gamutPolicy,
        ],
  )
}

export const OptimalChoices = memo(function OptimalChoices({
  state,
  colors,
  onApply,
}: OptimalChoicesProps) {
  const score = useMemo(() => scorePlateColors(colors), [colors])
  const signature = searchSignature(state)
  const [result, setResult] = useState<{ signature: string; choices: OptimalChoice[] } | null>(null)
  const [searching, setSearching] = useState(false)
  const stateRef = useRef(state)
  const timerRef = useRef<number | undefined>(undefined)
  stateRef.current = state

  useEffect(() => () => window.clearTimeout(timerRef.current), [])

  const search = () => {
    setSearching(true)
    window.clearTimeout(timerRef.current)
    // Yield one frame so the busy state paints before the search runs.
    timerRef.current = window.setTimeout(() => {
      const current = stateRef.current
      setResult({ signature: searchSignature(current), choices: suggestOptimalChoices(current) })
      setSearching(false)
    }, 30)
  }

  const choices = result?.signature === signature ? result.choices : null
  const currentKey = colors.map((color) => color.hex).join()
  const offTemplate =
    score.harmony.id === 'neutral'
      ? ''
      : score.harmony.deviation < 1
        ? ' · on template'
        : ` · ${Math.round(score.harmony.deviation)}° off`

  return (
    <section
      className="sampler-controls optimal-choices"
      aria-label="Optimal choices"
      data-tour="optimal"
    >
      <div className="sampler-section-heading">
        <div>
          <span className="eyebrow">Harmony &amp; coherence</span>
          <h2>Optimal choices</h2>
        </div>
        <Sparkles size={15} />
      </div>

      <div className="coherence-meter" title={score.harmony.method}>
        <output aria-label="Coherence score">{percent(score.total)}</output>
        <div>
          <strong>
            {score.harmony.name}
            {offTemplate}
          </strong>
          <span className="coherence-bar" aria-hidden="true">
            <span className="coherence-fill" style={{ width: `${percent(score.total)}%` }} />
          </span>
        </div>
      </div>

      <dl className="coherence-parts">
        {partLabels.map(([key, label, hint]) => (
          <div key={key} title={hint}>
            <dt>{label}</dt>
            <dd>
              <span className="coherence-bar" aria-hidden="true">
                <span
                  className="coherence-fill"
                  style={{ width: `${percent(score.parts[key])}%` }}
                />
              </span>
              <span className="sr-only">{percent(score.parts[key])} of 100</span>
            </dd>
          </div>
        ))}
      </dl>

      <button type="button" className="button secondary" onClick={search} disabled={searching}>
        <Sparkles size={13} />
        {searching ? 'Searching…' : choices ? 'Search again' : 'Suggest optimal placements'}
      </button>

      {choices &&
        (choices.length ? (
          <ul className="optimal-list">
            {choices.map((choice) => {
              const active = choice.swatches.join() === currentKey
              return (
                <li key={choice.id}>
                  <button
                    type="button"
                    className={`optimal-choice ${active ? 'active' : ''}`}
                    aria-pressed={active}
                    title={choice.score.harmony.method}
                    onClick={() => onApply(choice)}
                  >
                    <span className="optimal-swatches" aria-hidden="true">
                      {choice.swatches.map((hex, index) => (
                        // biome-ignore lint/suspicious/noArrayIndexKey: one swatch per palette slot
                        <span key={index} className="optimal-swatch" style={{ background: hex }} />
                      ))}
                    </span>
                    <span className="optimal-choice-text">
                      <strong>{choice.title}</strong>
                      <small>
                        {choice.patch.workspace === '2d'
                          ? choice.patch.shape2d === state.shape2d
                            ? `Current shape · ${choice.detail}`
                            : choice.detail
                          : choice.keepsShape
                            ? `Best overall · ${choice.detail}`
                            : choice.detail}
                      </small>
                    </span>
                    <output aria-label="Coherence score">{percent(choice.score.total)}</output>
                  </button>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="sampler-intent">No placement could be evaluated for this sampler.</p>
        ))}
      <p className="sampler-intent">
        {choices
          ? 'Each choice follows a different harmony method. Applying one is a single undo step.'
          : 'Scores hue harmony, lightness range, chroma balance, separation and gamut fit.'}
      </p>
    </section>
  )
})
