import { describe, expect, it } from 'vitest'
import {
  compileFormula,
  FormulaValidationError,
  presetFormulas,
  validateFormulaSet,
} from './formula'
import { samplerPresets } from './presets'
import {
  createSamplerState,
  getSamplerCurvePoints,
  getSamplerSamplePoints,
  normalizeSamplerState,
} from './sampler'

const hostileFormulas = [
  'globalThis.pwned = true',
  'window.alert(1)',
  'constructor("x")',
  'eval("1")',
  'Function("return 1")',
  't => t',
  't[0]',
  '"use strict"; 1',
  '1; 2',
  '1 // comment',
  '1 /* comment */',
  'alert(1)',
  'Math.sin(1)',
  'require("fs")',
  'process.exit()',
  '[1, 2]',
  '({ x: 1 })',
  '1 ? 2 : 3',
  '1 < 2',
  'let t = 1',
]

describe('formula parser and evaluator', () => {
  it('respects arithmetic precedence and right-associative power', () => {
    expect(compileFormula('2 + 3 * 4').evaluate(0)).toBe(14)
    expect(compileFormula('-2^2').evaluate(0)).toBe(-4)
    expect(compileFormula('2^3^2').evaluate(0)).toBe(512)
    expect(compileFormula('(2 + 3) * 4').evaluate(0)).toBe(20)
  })

  it('supports constants, t, and every whitelisted function', () => {
    expect(compileFormula('sin(pi / 2)').evaluate(0)).toBeCloseTo(1)
    expect(compileFormula('cos(tau)').evaluate(0)).toBeCloseTo(1)
    expect(compileFormula('abs(-3) + sqrt(9) + pow(2, 3)').evaluate(0)).toBe(14)
    expect(compileFormula('min(4, 2) + max(4, 2)').evaluate(0)).toBe(6)
    expect(compileFormula('clamp(mix(0, 10, 2), 0, 5)').evaluate(0)).toBe(5)
  })

  it('clamps t to the unit interval', () => {
    const formula = compileFormula('t')
    expect(formula.evaluate(-10)).toBe(0)
    expect(formula.evaluate(0.4)).toBe(0.4)
    expect(formula.evaluate(10)).toBe(1)
  })

  it('rejects hostile and non-whitelisted syntax', () => {
    hostileFormulas.forEach((source) => {
      expect(() => compileFormula(source)).toThrow(FormulaValidationError)
    })
  })

  it('enforces source length and node limits', () => {
    expect(() => compileFormula('1'.repeat(501))).toThrow(/500 characters/)
    const tooManyNodes = Array.from({ length: 101 }, () => '1').join('+')
    expect(() => compileFormula(tooManyNodes)).toThrow(/200-node/)
    const largeSet = {
      x: Array.from({ length: 70 }, () => '1').join('+'),
      y: Array.from({ length: 70 }, () => '1').join('+'),
      z: '0',
    }
    expect(() => validateFormulaSet(largeSet)).toThrow(/200-node/)
  })

  it('rejects numeric domain failures', () => {
    expect(() => compileFormula('1 / 0').evaluate(0)).toThrow(/Division by zero/)
    expect(() => compileFormula('1 % 0').evaluate(0)).toThrow(/Modulo by zero/)
    expect(() => compileFormula('sqrt(-1)').evaluate(0)).toThrow(/non-negative/)
    expect(() => compileFormula('pow(1e308, 2)').evaluate(0)).toThrow(/non-finite/)
    expect(() => compileFormula('clamp(1, 2, 0)').evaluate(0)).toThrow(/minimum/)
  })

  it('rejects formula sets that fail anywhere in the sampling interval', () => {
    expect(() => validateFormulaSet({ x: 'sqrt(-1)', y: '0', z: '0' })).toThrow(
      /Formula failed at t=0.00/,
    )
    expect(() => validateFormulaSet({ x: 'sqrt(t - 0.5)', y: '0', z: '0' })).toThrow(
      /Formula failed at t=0.00/,
    )
    expect(() => validateFormulaSet({ x: '1 / (t - 0.5)', y: '0', z: '0' })).toThrow(
      /Formula failed at t=0.50/,
    )
    expect(() => validateFormulaSet({ x: 'sqrt(abs(sin(t*tau)))', y: '0', z: '0' })).not.toThrow()
  })
})

describe('custom sampler formulas', () => {
  it('generates deterministic curves and samples', () => {
    const sampler = createSamplerState('custom', {
      formula: { x: 'cos(t*tau)', y: 'sin(t*tau)', z: '0' },
      sampling: { count: 5, distribution: 'arc-length', phase: 0 },
    })
    const curve = getSamplerCurvePoints(sampler, 128)
    const samples = getSamplerSamplePoints(sampler)
    expect(curve).toHaveLength(129)
    expect(samples).toHaveLength(5)
    expect(curve[0][0]).toBeCloseTo(1)
    expect(curve[0][1]).toBeCloseTo(0)
    expect(curve[128][0]).toBeCloseTo(1)
    expect(curve[128][1]).toBeCloseTo(0)
    expect(getSamplerCurvePoints(sampler, 128)).toEqual(curve)
    expect(samples.every((point) => point.every(Number.isFinite))).toBe(true)
  })

  it('supports uniform-t sampling for custom formulas', () => {
    const sampler = createSamplerState('custom', {
      formula: { x: 't', y: 't*t', z: '0' },
      sampling: { count: 3, distribution: 'uniform-t', phase: 0 },
    })
    expect(getSamplerSamplePoints(sampler)).toEqual([
      [0, 0, 0],
      [0.5, 0.25, 0],
      [1, 1, 0],
    ])
  })

  it('does not execute or render invalid formulas', () => {
    const sampler = createSamplerState('custom', {
      formula: { x: 'globalThis.pwned = true', y: '0', z: '0' },
    })
    expect(getSamplerCurvePoints(sampler, 16)).toEqual([])
    expect(getSamplerSamplePoints(sampler)).toEqual([])
    expect(normalizeSamplerState(sampler)).toBeNull()
  })

  it('keeps the last valid curve when a formula has an invalid numeric domain', () => {
    const sampler = createSamplerState('custom', {
      formula: { x: 'sqrt(-1)', y: '0', z: '0' },
    })
    expect(getSamplerCurvePoints(sampler, 16)).toEqual([])
    expect(getSamplerSamplePoints(sampler)).toEqual([])
    expect(normalizeSamplerState(sampler)).toBeNull()
  })

  it('fails closed when a domain error occurs between validation samples', () => {
    const sampler = createSamplerState('custom', {
      formula: { x: '1 / (t - 1/512)', y: '0', z: '0' },
    })
    expect(() => validateFormulaSet(sampler.formula ?? { x: '0', y: '0', z: '0' })).not.toThrow()
    expect(getSamplerCurvePoints(sampler, 512)).toEqual([])
    expect(getSamplerSamplePoints(sampler)).toEqual([])
  })

  it('normalizes valid custom state', () => {
    const sampler = createSamplerState('custom', {
      formula: { x: 't', y: 'sin(t*tau)', z: '0' },
    })
    expect(normalizeSamplerState(sampler)).toEqual(sampler)
  })
})

describe('preset formulas', () => {
  it('keeps every preset formula valid and within the node budget', () => {
    presetFormulas.forEach((preset) => {
      expect(validateFormulaSet(preset.formula).nodeCount).toBeLessThanOrEqual(200)
    })
  })

  it('approximates every named shape counterpart', () => {
    presetFormulas.forEach((presetFormula) => {
      const preset = samplerPresets.find((item) => item.id === presetFormula.id)
      expect(preset).toBeDefined()
      if (!preset) throw new Error('Missing matching sampler preset.')
      const custom = createSamplerState('custom', { formula: presetFormula.formula })
      const customPoints = getSamplerCurvePoints(custom, 128)
      const presetPoints = getSamplerCurvePoints(preset.sampler, 128)
      const meanDistance =
        customPoints.reduce((total, point) => {
          const nearest = Math.min(
            ...presetPoints.map((candidate) =>
              Math.hypot(point[0] - candidate[0], point[1] - candidate[1], point[2] - candidate[2]),
            ),
          )
          return total + nearest
        }, 0) / customPoints.length
      expect(meanDistance).toBeLessThan(0.55)
    })
  })
})
