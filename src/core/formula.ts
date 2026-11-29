import type { Vec3 } from './types'

export type FormulaFunction =
  | 'sin'
  | 'cos'
  | 'abs'
  | 'sqrt'
  | 'pow'
  | 'min'
  | 'max'
  | 'clamp'
  | 'mix'

export type FormulaNode =
  | { type: 'number'; value: number }
  | { type: 'variable'; name: 't' }
  | { type: 'unary'; operator: '+' | '-'; argument: FormulaNode }
  | {
      type: 'binary'
      operator: BinaryOperator
      left: FormulaNode
      right: FormulaNode
    }
  | { type: 'call'; name: FormulaFunction; args: FormulaNode[] }

export interface FormulaSet {
  x: string
  y: string
  z: string
}

export interface CompiledFormula {
  ast: FormulaNode
  nodeCount: number
  evaluate: (t: number) => number
}

export interface ValidatedFormulaSet {
  formula: FormulaSet
  nodeCount: number
  evaluate: (t: number) => Vec3
}

export class FormulaValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'FormulaValidationError'
  }
}

const MAX_FORMULA_LENGTH = 500
const MAX_NODES = 200
const VALIDATION_SAMPLES = 33
const functionArities: Record<FormulaFunction, number> = {
  sin: 1,
  cos: 1,
  abs: 1,
  sqrt: 1,
  pow: 2,
  min: 2,
  max: 2,
  clamp: 3,
  mix: 3,
}
const functionNames = new Set<string>(Object.keys(functionArities))
type BinaryOperator = '+' | '-' | '*' | '/' | '%' | '^'

const precedence: Record<BinaryOperator, number> = {
  '+': 10,
  '-': 10,
  '*': 20,
  '/': 20,
  '%': 20,
  '^': 30,
}

class FormulaParser {
  private position = 0
  private nodeCount = 0

  constructor(private readonly source: string) {}

  parse(): FormulaNode {
    if (!this.source.trim()) throw new FormulaValidationError('Formula cannot be empty.')
    const node = this.parseExpression(0)
    this.skipWhitespace()
    if (this.position !== this.source.length) {
      throw new FormulaValidationError(`Unexpected token at position ${this.position}.`)
    }
    return node
  }

  private addNode(node: FormulaNode): FormulaNode {
    this.nodeCount += 1
    if (this.nodeCount > MAX_NODES) {
      throw new FormulaValidationError(`Formula exceeds the ${MAX_NODES}-node limit.`)
    }
    return node
  }

  private skipWhitespace() {
    while (/\s/.test(this.source[this.position] ?? '')) this.position += 1
  }

  private parseExpression(minimumPrecedence: number): FormulaNode {
    let left = this.parsePrefix()
    while (true) {
      this.skipWhitespace()
      const operator = this.source[this.position] as BinaryOperator | undefined
      if (!operator || !(operator in precedence)) break
      const operatorPrecedence = precedence[operator]
      if (operatorPrecedence < minimumPrecedence) break
      this.position += 1
      const nextMinimum = operator === '^' ? operatorPrecedence : operatorPrecedence + 1
      const right = this.parseExpression(nextMinimum)
      left = this.addNode({
        type: 'binary',
        operator,
        left,
        right,
      })
    }
    return left
  }

  private parsePrefix(): FormulaNode {
    this.skipWhitespace()
    const character = this.source[this.position]
    if (!character) throw new FormulaValidationError('Unexpected end of formula.')

    if (character === '+' || character === '-') {
      this.position += 1
      return this.addNode({
        type: 'unary',
        operator: character,
        argument: this.parseExpression(25),
      })
    }

    if (character === '(') {
      this.position += 1
      const expression = this.parseExpression(0)
      this.skipWhitespace()
      if (this.source[this.position] !== ')') {
        throw new FormulaValidationError('Missing closing parenthesis.')
      }
      this.position += 1
      return expression
    }

    const numberMatch = this.source
      .slice(this.position)
      .match(/^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/)
    if (numberMatch) {
      this.position += numberMatch[0].length
      const value = Number(numberMatch[0])
      if (!Number.isFinite(value)) {
        throw new FormulaValidationError('Numeric literal is not finite.')
      }
      return this.addNode({ type: 'number', value })
    }

    const identifierMatch = this.source.slice(this.position).match(/^[A-Za-z_][A-Za-z0-9_]*/)
    if (!identifierMatch) {
      throw new FormulaValidationError(`Unexpected token "${character}".`)
    }
    const identifier = identifierMatch[0]
    this.position += identifier.length

    if (identifier === 't') return this.addNode({ type: 'variable', name: 't' })
    if (identifier === 'pi') return this.addNode({ type: 'number', value: Math.PI })
    if (identifier === 'tau') return this.addNode({ type: 'number', value: Math.PI * 2 })
    if (!functionNames.has(identifier)) {
      throw new FormulaValidationError(`Unknown identifier "${identifier}".`)
    }

    this.skipWhitespace()
    if (this.source[this.position] !== '(') {
      throw new FormulaValidationError(`Function "${identifier}" requires parentheses.`)
    }
    this.position += 1
    const args: FormulaNode[] = []
    this.skipWhitespace()
    if (this.source[this.position] !== ')') {
      while (true) {
        args.push(this.parseExpression(0))
        this.skipWhitespace()
        if (this.source[this.position] === ')') break
        if (this.source[this.position] !== ',') {
          throw new FormulaValidationError(`Missing comma in "${identifier}".`)
        }
        this.position += 1
      }
    }
    this.position += 1
    const name = identifier as FormulaFunction
    if (args.length !== functionArities[name]) {
      throw new FormulaValidationError(
        `Function "${name}" expects ${functionArities[name]} arguments.`,
      )
    }
    return this.addNode({ type: 'call', name, args })
  }
}

function finiteResult(value: number) {
  if (!Number.isFinite(value)) {
    throw new FormulaValidationError('Formula produced a non-finite value.')
  }
  return value
}

function evaluateNode(node: FormulaNode, t: number): number {
  switch (node.type) {
    case 'number':
      return node.value
    case 'variable':
      return t
    case 'unary':
      return node.operator === '-'
        ? -evaluateNode(node.argument, t)
        : evaluateNode(node.argument, t)
    // biome-ignore lint/suspicious/noFallthroughSwitchClause: exhaustive discriminated union
    case 'binary': {
      const left = evaluateNode(node.left, t)
      const right = evaluateNode(node.right, t)
      switch (node.operator) {
        case '+':
          return finiteResult(left + right)
        case '-':
          return finiteResult(left - right)
        case '*':
          return finiteResult(left * right)
        case '/':
          if (right === 0) throw new FormulaValidationError('Division by zero.')
          return finiteResult(left / right)
        case '%':
          if (right === 0) throw new FormulaValidationError('Modulo by zero.')
          return finiteResult(left % right)
        case '^':
          return finiteResult(left ** right)
      }
    }
    case 'call': {
      const args = node.args.map((argument) => evaluateNode(argument, t))
      switch (node.name) {
        case 'sin':
          return finiteResult(Math.sin(args[0]))
        case 'cos':
          return finiteResult(Math.cos(args[0]))
        case 'abs':
          return Math.abs(args[0])
        case 'sqrt':
          if (args[0] < 0) throw new FormulaValidationError('sqrt requires a non-negative value.')
          return finiteResult(Math.sqrt(args[0]))
        case 'pow':
          return finiteResult(args[0] ** args[1])
        case 'min':
          return Math.min(args[0], args[1])
        case 'max':
          return Math.max(args[0], args[1])
        case 'clamp':
          if (args[1] > args[2]) {
            throw new FormulaValidationError('clamp minimum cannot exceed maximum.')
          }
          return Math.min(args[2], Math.max(args[1], args[0]))
        case 'mix':
          return finiteResult(args[0] + (args[1] - args[0]) * args[2])
      }
    }
  }
}

function countNodes(node: FormulaNode): number {
  switch (node.type) {
    case 'number':
    case 'variable':
      return 1
    case 'unary':
      return 1 + countNodes(node.argument)
    case 'binary':
      return 1 + countNodes(node.left) + countNodes(node.right)
    case 'call':
      return 1 + node.args.reduce((total, argument) => total + countNodes(argument), 0)
  }
}

export function compileFormula(source: string): CompiledFormula {
  if (source.length > MAX_FORMULA_LENGTH) {
    throw new FormulaValidationError(`Formula exceeds ${MAX_FORMULA_LENGTH} characters.`)
  }
  const ast = new FormulaParser(source).parse()
  const nodeCount = countNodes(ast)
  return {
    ast,
    nodeCount,
    evaluate: (t: number) => evaluateNode(ast, Math.min(1, Math.max(0, t))),
  }
}

export function validateFormulaSet(formula: FormulaSet): ValidatedFormulaSet {
  const x = compileFormula(formula.x)
  const y = compileFormula(formula.y)
  const z = compileFormula(formula.z)
  const nodeCount = x.nodeCount + y.nodeCount + z.nodeCount
  if (nodeCount > MAX_NODES) {
    throw new FormulaValidationError(`Formula set exceeds the ${MAX_NODES}-node limit.`)
  }
  for (let index = 0; index < VALIDATION_SAMPLES; index += 1) {
    const t = index / (VALIDATION_SAMPLES - 1)
    try {
      x.evaluate(t)
      y.evaluate(t)
      z.evaluate(t)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Invalid numeric result.'
      throw new FormulaValidationError(`Formula failed at t=${t.toFixed(2)}: ${message}`)
    }
  }
  const normalized: FormulaSet = {
    x: formula.x.trim(),
    y: formula.y.trim(),
    z: formula.z.trim(),
  }
  return {
    formula: normalized,
    nodeCount,
    evaluate: (t: number): Vec3 => [x.evaluate(t), y.evaluate(t), z.evaluate(t)],
  }
}

export const defaultFormula: FormulaSet = {
  x: 'mix(-1.1, 1.1, t)',
  y: '0',
  z: '0',
}

const starRadius = 'mix(0.52, 1.35, pow(abs(cos(2.5*t*tau)), 0.7))'

export const presetFormulas: Array<{ id: string; name: string; formula: FormulaSet }> = [
  {
    id: 'complement-line',
    name: 'Complement Line',
    formula: defaultFormula,
  },
  {
    id: 'analogous-arc',
    name: 'Analogous Arc',
    formula: {
      x: 'cos(mix(-pi*0.45, pi*0.45, t))*1.2',
      y: 'sin(mix(-pi*0.45, pi*0.45, t))*1.2',
      z: '0',
    },
  },
  {
    id: 'triad-triangle',
    name: 'Triad Triangle',
    formula: {
      x: 'cos(t*tau)*(0.82+0.18*cos(3*t*tau))*1.2',
      y: 'sin(t*tau)*(0.82+0.18*cos(3*t*tau))*1.2',
      z: '0',
    },
  },
  {
    id: 'tetrad-ring',
    name: 'Tetrad Ring',
    formula: {
      x: 'cos(t*tau)*1.15',
      y: 'sin(t*tau)*1.15',
      z: '0',
    },
  },
  {
    id: 'polygon',
    name: 'Polygon',
    formula: {
      x: 'cos(t*tau)*(0.86+0.14*cos(6*t*tau))*1.2',
      y: 'sin(t*tau)*(0.86+0.14*cos(6*t*tau))*1.2',
      z: '0',
    },
  },
  {
    id: 'star',
    name: 'Star',
    formula: {
      x: `cos(t*tau)*${starRadius}`,
      y: `sin(t*tau)*${starRadius}`,
      z: '0',
    },
  },
  {
    id: 'tint-helix',
    name: 'Tint Helix',
    formula: {
      x: 'cos(t*tau*2.25)*0.82',
      y: 'sin(t*tau*2.25)*0.82',
      z: 'mix(-1, 1, t)',
    },
  },
  {
    id: 'lissajous',
    name: 'Lissajous',
    formula: {
      x: 'sin(3*t*tau+pi/2)',
      y: 'sin(2*t*tau)',
      z: '0',
    },
  },
  {
    id: 'rose',
    name: 'Rose',
    formula: {
      x: 'cos(5*t*tau)*1.3*cos(t*tau)',
      y: 'cos(5*t*tau)*1.3*sin(t*tau)',
      z: '0',
    },
  },
]
