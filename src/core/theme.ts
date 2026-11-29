import { accessibleTextColor, mixOklch, oklchToHex, shiftLightness } from './color'
import type { ColourRole, OklchTuple, PlateColor, PlateState } from './types'

type ThemeTokens = Record<string, OklchTuple>

const tokenOrder = [
  'background',
  'foreground',
  'card',
  'card-foreground',
  'popover',
  'popover-foreground',
  'primary',
  'primary-foreground',
  'secondary',
  'secondary-foreground',
  'muted',
  'muted-foreground',
  'accent',
  'accent-foreground',
  'destructive',
  'destructive-foreground',
  'border',
  'input',
  'ring',
  'chart-1',
  'chart-2',
  'chart-3',
  'chart-4',
  'chart-5',
  'sidebar',
  'sidebar-foreground',
  'sidebar-primary',
  'sidebar-primary-foreground',
  'sidebar-accent',
  'sidebar-accent-foreground',
  'sidebar-border',
  'sidebar-ring',
]

function roleColor(colors: PlateColor[], role: ColourRole, fallback: number) {
  return (
    colors.find((color) => color.role === role)?.oklch ?? colors[fallback % colors.length].oklch
  )
}

function foregroundFor(background: OklchTuple): OklchTuple {
  return accessibleTextColor(oklchToHex(...background)) === '#151417' ? [0.15, 0, 0] : [0.98, 0, 0]
}

function createTokens(colors: PlateColor[], dark: boolean): ThemeTokens {
  const baseBackground = roleColor(colors, 'Background', 0)
  const baseForeground = roleColor(colors, 'Text', colors.length - 1)
  const background = dark
    ? shiftLightness(baseBackground, -Math.max(0, baseBackground[0] - 0.16))
    : baseBackground
  const foreground = dark
    ? shiftLightness(baseForeground, Math.max(0, 0.94 - baseForeground[0]))
    : baseForeground
  const primary = roleColor(colors, 'Primary', 1)
  const secondary = dark
    ? mixOklch(roleColor(colors, 'Secondary', 1), background, 0.35)
    : roleColor(colors, 'Secondary', 1)
  const accent = roleColor(colors, 'Accent', 2)
  const card = mixOklch(background, secondary, 0.38)
  const muted = mixOklch(background, secondary, 0.22)
  const border = mixOklch(background, foreground, 0.18)
  const input = mixOklch(background, foreground, 0.26)
  const sidebar = mixOklch(background, card, 0.35)
  const destructive: OklchTuple = [0.58, 0.22, 25]

  return {
    background,
    foreground,
    card,
    'card-foreground': foreground,
    popover: card,
    'popover-foreground': foreground,
    primary,
    'primary-foreground': foregroundFor(primary),
    secondary,
    'secondary-foreground': foregroundFor(secondary),
    muted,
    'muted-foreground': mixOklch(foreground, muted, 0.42),
    accent,
    'accent-foreground': foregroundFor(accent),
    destructive,
    'destructive-foreground': foregroundFor(destructive),
    border,
    input,
    ring: primary,
    'chart-1': primary,
    'chart-2': accent,
    'chart-3': secondary,
    'chart-4': mixOklch(primary, accent, 0.5),
    'chart-5': mixOklch(secondary, foreground, 0.28),
    sidebar,
    'sidebar-foreground': foreground,
    'sidebar-primary': primary,
    'sidebar-primary-foreground': foregroundFor(primary),
    'sidebar-accent': muted,
    'sidebar-accent-foreground': foreground,
    'sidebar-border': border,
    'sidebar-ring': primary,
  }
}

function formatOklch(color: OklchTuple) {
  return `oklch(${color[0].toFixed(4)} ${color[1].toFixed(4)} ${color[2].toFixed(2)})`
}

function renderTokens(tokens: ThemeTokens) {
  return tokenOrder.map((token) => `  --${token}: ${formatOklch(tokens[token])};`).join('\n')
}

export function generateShadcnTheme(colors: PlateColor[]) {
  const light = createTokens(colors, false)
  const dark = createTokens(colors, true)
  const themeMappings = tokenOrder.map((token) => `  --color-${token}: var(--${token});`).join('\n')

  return `@custom-variant dark (&:is(.dark *));

:root {
  --radius: 0.625rem;
${renderTokens(light)}
}

.dark {
${renderTokens(dark)}
}

@theme inline {
${themeMappings}
  --radius-sm: calc(var(--radius) * 0.6);
  --radius-md: calc(var(--radius) * 0.8);
  --radius-lg: var(--radius);
  --radius-xl: calc(var(--radius) * 1.4);
  --radius-2xl: calc(var(--radius) * 1.8);
  --radius-3xl: calc(var(--radius) * 2.2);
  --radius-4xl: calc(var(--radius) * 2.6);
}
`
}

function escapeMarkdown(value: string) {
  return value.replaceAll('|', '\\|').replaceAll('\n', ' ')
}

export function generateDesignMd(state: PlateState, colors: PlateColor[]) {
  const byRole = (role: ColourRole, fallback: number) =>
    colors.find((color) => color.role === role) ?? colors[fallback % colors.length]
  const primary = byRole('Primary', 1)
  const secondary = byRole('Secondary', 1)
  const accent = byRole('Accent', 2)
  const background = byRole('Background', 0)
  const foreground = byRole('Text', colors.length - 1)
  const corrected = colors.filter((color) => color.corrected).length
  const paletteRows = colors
    .map(
      (color) =>
        `| ${color.role} | \`${color.hex.toUpperCase()}\` | \`oklch(${color.oklch[0].toFixed(3)} ${color.oklch[1].toFixed(3)} ${color.oklch[2].toFixed(1)})\` | ${color.corrected ? 'Gamut mapped' : 'In gamut'} |`,
    )
    .join('\n')

  return `---
name: ${JSON.stringify(state.name || 'Kromaweft Palette')}
colors:
  primary: "${primary.hex}"
  secondary: "${secondary.hex}"
  accent: "${accent.hex}"
  background: "${background.hex}"
  foreground: "${foreground.hex}"
typography:
  headline:
    fontFamily: Inter
    fontSize: 2rem
    fontWeight: 700
  body:
    fontFamily: Inter
    fontSize: 1rem
    fontWeight: 400
rounded:
  sm: 4px
  md: 8px
  lg: 12px
spacing:
  sm: 8px
  md: 16px
  lg: 32px
---

## Overview

${escapeMarkdown(state.name || 'Kromaweft Palette')} is a geometry-derived colour system generated in OKLCH. Use the semantic roles below consistently across product UI, marketing surfaces, and agent-generated components. Preserve the palette's overall lightness rhythm and avoid introducing unrelated accent colours.

## Colors

| Role | HEX | OKLCH | Status |
| --- | --- | --- | --- |
${paletteRows}

- **Primary:** main actions, active navigation, selected states, and key brand moments.
- **Secondary:** supporting surfaces, secondary buttons, cards, and data visualization.
- **Accent:** highlights, badges, charts, and focused emphasis. Use sparingly.
- **Background:** the default application canvas and large page surfaces.
- **Foreground:** primary text, icons, and high-emphasis content.
- ${corrected} colour${corrected === 1 ? ' was' : 's were'} mapped into sRGB gamut. Use the exported HEX values for implementation.

## Typography

- Use Inter or a comparable neutral grotesk for headings and body text.
- Headlines: 600–700 weight, tight letter spacing, 32–48 px for major page titles.
- Body: 400–500 weight, 14–16 px, 1.5 line height.
- Do not use colour alone to communicate hierarchy; pair colour with weight, size, and spacing.

## Layout

- Use an 8 px spacing scale with 16 px and 32 px section rhythms.
- Keep primary actions aligned and give interactive targets at least 24 px of hit area.
- Prefer generous whitespace, clear grouping, and restrained card density.
- Use the Background token for page surfaces and Secondary tokens for grouped content.

## Elevation & Depth

- Use subtle borders and shadows rather than heavy gradients or glow effects.
- Default cards: 1 px border, 12–16 px radius, low-opacity shadow.
- Popovers and dialogs: stronger shadow, same semantic surface tokens, clear focus ring.
- Keep elevation consistent across light and dark variants.

## Shapes

- Use the radius scale defined in front matter: 4 px small, 8 px medium, 12 px large.
- Prefer rounded rectangles and simple geometric forms.
- Avoid mixing sharp corners, pill shapes, and circular controls without a clear hierarchy.

## Components

- Buttons: Primary for the main action, Secondary for supporting actions, Accent for restrained highlights.
- Inputs: 1 px Input border, visible focus ring, Background or Card surface.
- Cards: Card background, Foreground text, subtle Border, 12–16 px radius.
- Navigation: Background or Sidebar surface, Primary active state, Foreground labels.
- Charts: use Chart 1–5 tokens in order and label series directly.

## Do's and Don'ts

- Do use semantic tokens instead of hard-coded one-off colours.
- Do maintain contrast and test text against its actual surface.
- Do keep Accent usage focused and intentional.
- Do preserve the generated palette when extending the UI.
- Don't use colour as the only indicator of state or meaning.
- Don't introduce unrelated gradients, glows, or decorative colour noise.
- Don't place low-contrast text on saturated Primary or Accent surfaces.
`
}
