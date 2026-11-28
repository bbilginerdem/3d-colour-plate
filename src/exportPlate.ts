import type { PlateColor, PlateState } from './types'

function escapeXml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

export function buildPlateSvg(state: PlateState, colors: PlateColor[]) {
  const dark = state.background === 'dark'
  const light = state.background === 'light'
  const background = dark ? '#0b0b0d' : light ? '#f4f1ea' : 'none'
  const foreground = light ? '#17161a' : '#f7f4ee'
  const panel = light ? '#ffffff' : '#17161b'
  const panelOpacity = state.background === 'transparent' ? '0.94' : '1'
  const stripeWidth = 1200 / colors.length
  const isDisc = state.workspace === '2d'
  const centerX = 600
  const centerY = state.showLegend ? 410 : 590
  const radiusX = isDisc ? 340 : 440
  const radiusY = isDisc ? 340 : 305
  const clipShape = isDisc
    ? `<circle cx="${centerX}" cy="${centerY}" r="${radiusX}"/>`
    : `<ellipse cx="${centerX}" cy="${centerY}" rx="${radiusX}" ry="${radiusY}"/>`
  const outlineShape = isDisc
    ? `<circle cx="${centerX}" cy="${centerY}" r="${radiusX}" fill="none" stroke="${foreground}" stroke-opacity=".72" stroke-width="2"/>`
    : `<ellipse cx="${centerX}" cy="${centerY}" rx="${radiusX}" ry="${radiusY}" fill="none" stroke="${foreground}" stroke-opacity=".72" stroke-width="2"/>`

  const handles = isDisc ? state.handles2d : state.handles3d
  const handlePoints = handles
    .map((handle, index) => {
      const x = centerX + handle.x * radiusX
      const y = centerY + handle.y * radiusY
      return `<circle cx="${x}" cy="${y}" r="10" fill="${foreground}" stroke="#0b0b0d" stroke-width="3"/><text x="${x}" y="${y + 4}" text-anchor="middle" font-family="Arial, sans-serif" font-size="10" font-weight="700" fill="#0b0b0d">${index + 1}</text>`
    })
    .join('')
  const handleLines = handles
    .map((handle) => {
      const x = centerX + handle.x * radiusX
      const y = centerY + handle.y * radiusY
      return `<line x1="${centerX}" y1="${centerY}" x2="${x}" y2="${y}" stroke="${foreground}" stroke-opacity=".32" stroke-width="1.5"/>`
    })
    .join('')

  const columns = colors.length > 5 ? 2 : 1
  const rows = Math.ceil(colors.length / columns)
  const legendWidth = columns === 2 ? 1040 : 720
  const legendX = (1200 - legendWidth) / 2
  const legendY = state.showLegend ? 790 : 0
  const legendHeight = rows * 66 + 34
  const cellWidth = legendWidth / columns
  const legend = colors
    .map((color, index) => {
      const column = index % columns
      const row = Math.floor(index / columns)
      const x = legendX + column * cellWidth + 24
      const y = legendY + row * 66 + 24
      const [lightness, chroma, hue] = color.oklch
      return `<g>
        <rect x="${x}" y="${y}" width="42" height="42" rx="10" fill="${color.hex}"/>
        <text x="${x + 58}" y="${y + 15}" font-family="Arial, sans-serif" font-size="14" font-weight="700" fill="${foreground}">${escapeXml(color.role)}</text>
        <text x="${x + 58}" y="${y + 34}" font-family="Arial, sans-serif" font-size="12" fill="${foreground}" fill-opacity=".66">${color.hex.toUpperCase()} · oklch(${lightness.toFixed(2)} ${chroma.toFixed(2)} ${hue.toFixed(0)})</text>
      </g>`
    })
    .join('')

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1200" viewBox="0 0 1200 1200">
  <defs>
    <clipPath id="plate-clip">${clipShape}</clipPath>
  </defs>
  ${background !== 'none' ? `<rect width="1200" height="1200" fill="${background}"/>` : ''}
  <text x="72" y="70" font-family="Arial, sans-serif" font-size="18" font-weight="700" letter-spacing="4" fill="${foreground}">KROMAWEFT</text>
  <text x="1128" y="70" text-anchor="end" font-family="Arial, sans-serif" font-size="15" fill="${foreground}" fill-opacity=".62">${isDisc ? '2D SPECTRAL DISC' : '3D SYMMETRIC ELLIPSE'}</text>
  <text x="72" y="116" font-family="Arial, sans-serif" font-size="30" font-weight="700" fill="${foreground}">${escapeXml(state.name || 'Untitled plate')}</text>
  <g clip-path="url(#plate-clip)">
    <g transform="rotate(-12 ${centerX} ${centerY})">
      ${colors
        .map(
          (color, index) =>
            `<rect x="${centerX - radiusX - 80 + index * stripeWidth}" y="${centerY - radiusY - 80}" width="${stripeWidth + 1}" height="${radiusY * 2 + 160}" fill="${color.hex}"/>`,
        )
        .join('')}
    </g>
    ${handleLines}
  </g>
  ${outlineShape}
  ${handlePoints}
  ${
    state.showLegend
      ? `<rect x="${legendX}" y="${legendY}" width="${legendWidth}" height="${legendHeight}" rx="24" fill="${panel}" fill-opacity="${panelOpacity}"/>${legend}`
      : ''
  }
</svg>`
}

export function svgBlob(state: PlateState, colors: PlateColor[]) {
  return new Blob([buildPlateSvg(state, colors)], { type: 'image/svg+xml' })
}

export async function pngBlob(
  state: PlateState,
  colors: PlateColor[],
  size: number,
) {
  const svg = buildPlateSvg(state, colors)
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas is unavailable')
    context.drawImage(image, 0, 0, size, size)
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob)
        else reject(new Error('PNG export failed'))
      }, 'image/png')
    })
  } finally {
    URL.revokeObjectURL(url)
  }
}
