import { describe, expect, it } from 'vitest'
import { createDefaultPlate, generatePalette } from './plate'
import { generateDesignMd, generateShadcnTheme } from './theme'

describe('theme exports', () => {
  it('generates Shadcn semantic tokens for light and dark themes', () => {
    const colors = generatePalette(createDefaultPlate())
    const css = generateShadcnTheme(colors)
    expect(css).toContain(':root {')
    expect(css).toContain('.dark {')
    expect(css).toContain('@theme inline {')
    expect(css).toContain('--color-background: var(--background);')
    expect(css).toContain('--color-primary-foreground: var(--primary-foreground);')
    expect(css).toContain('--color-sidebar-accent: var(--sidebar-accent);')
    expect(css).toContain('--radius-4xl: calc(var(--radius) * 2.6);')
  })

  it('generates a canonical eight-section DESIGN.md', () => {
    const state = createDefaultPlate({ name: 'Studio | Field notes' })
    const colors = generatePalette(state)
    const markdown = generateDesignMd(state, colors)
    const headings = [
      '## Overview',
      '## Colors',
      '## Typography',
      '## Layout',
      '## Elevation & Depth',
      '## Shapes',
      '## Components',
      "## Do's and Don'ts",
    ]
    let previous = -1
    headings.forEach((heading) => {
      const index = markdown.indexOf(heading)
      expect(index).toBeGreaterThan(previous)
      previous = index
    })
    expect(markdown).toContain('name: "Studio | Field notes"')
    expect(markdown).toContain('| Primary |')
    expect(markdown).toContain('Gamut mapped')
  })
})
