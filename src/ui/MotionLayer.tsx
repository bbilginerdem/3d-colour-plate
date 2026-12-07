import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { paletteIndexForSeed } from '../core/motion'
import type { PlateColor } from '../core/types'
import { createParticleSprite } from '../scene/particleSprite'
import { usePrefersReducedMotion } from './usePrefersReducedMotion'

interface MotionLayerProps {
  colors: PlateColor[]
}

const MAX_PARTICLES = 180
// Successive particles step through the palette by the golden ratio, so every
// chosen colour shows up evenly instead of by chance.
const GOLDEN_STEP = 0.61803398875
const FALLBACK_COLOUR = new THREE.Color('#f7f4ee')

export function MotionLayer({ colors }: MotionLayerProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const paletteRef = useRef<THREE.Color[]>([])
  const reducedMotion = usePrefersReducedMotion()

  useEffect(() => {
    paletteRef.current = colors.map((color) => new THREE.Color(color.hex))
  }, [colors])

  useEffect(() => {
    const container = containerRef.current
    if (!container || reducedMotion) return

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true })
    } catch {
      return
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setClearColor(0x000000, 0)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.domElement.setAttribute('aria-hidden', 'true')
    container.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.OrthographicCamera(0, 1, 1, 0, 0, 10)
    camera.position.z = 5

    const positions = new Float32Array(MAX_PARTICLES * 3)
    const colourValues = new Float32Array(MAX_PARTICLES * 4)
    const colourSeeds = new Float32Array(MAX_PARTICLES)
    const velocities = new Float32Array(MAX_PARTICLES * 3)
    const lives = new Float32Array(MAX_PARTICLES)
    const maxLives = new Float32Array(MAX_PARTICLES)
    positions.fill(10000)

    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geometry.setAttribute('color', new THREE.BufferAttribute(colourValues, 4))
    // Opaque round sprites with per-particle alpha keep each palette colour true;
    // additive blending washed light colours out and hid dark ones.
    const sprite = createParticleSprite()
    const material = new THREE.PointsMaterial({
      size: 8,
      map: sprite,
      vertexColors: true,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      sizeAttenuation: false,
    })
    const points = new THREE.Points(geometry, material)
    points.frustumCulled = false
    scene.add(points)

    let frame: number | null = null
    let previous = performance.now()
    let hidden = document.hidden
    let lastTrail = 0
    let cursor = 0
    let spawned = 0
    let magnetic: HTMLElement | null = null

    const resize = () => {
      const width = window.innerWidth
      const height = window.innerHeight
      renderer.setSize(width, height, false)
      camera.left = -width / 2
      camera.right = width / 2
      camera.top = height / 2
      camera.bottom = -height / 2
      camera.updateProjectionMatrix()
    }

    const spawn = (x: number, y: number, count: number, force: number) => {
      const palette = paletteRef.current
      for (let particle = 0; particle < count; particle += 1) {
        let slot = -1
        for (let attempt = 0; attempt < MAX_PARTICLES; attempt += 1) {
          const candidate = (cursor + attempt) % MAX_PARTICLES
          if (lives[candidate] <= 0) {
            slot = candidate
            cursor = (candidate + 1) % MAX_PARTICLES
            break
          }
        }
        if (slot < 0) return
        const angle = Math.random() * Math.PI * 2
        const speed = force * (0.35 + Math.random() * 0.9)
        const offset = slot * 3
        positions[offset] = x
        positions[offset + 1] = -y
        positions[offset + 2] = 0
        velocities[offset] = Math.cos(angle) * speed
        velocities[offset + 1] = Math.sin(angle) * speed
        velocities[offset + 2] = 0
        colourSeeds[slot] = (spawned * GOLDEN_STEP) % 1
        spawned += 1
        const colour = palette.length
          ? palette[paletteIndexForSeed(colourSeeds[slot], palette.length)]
          : FALLBACK_COLOUR
        const rgba = slot * 4
        colourValues[rgba] = colour.r
        colourValues[rgba + 1] = colour.g
        colourValues[rgba + 2] = colour.b
        colourValues[rgba + 3] = 1
        maxLives[slot] = 0.35 + Math.random() * 0.45
        lives[slot] = maxLives[slot]
      }
      geometry.attributes.position.needsUpdate = true
      geometry.attributes.color.needsUpdate = true
      start()
    }

    const renderFrame = (now: number) => {
      frame = null
      if (hidden) return
      const delta = Math.min(0.05, (now - previous) / 1000)
      previous = now
      const palette = paletteRef.current
      let active = false

      for (let index = 0; index < MAX_PARTICLES; index += 1) {
        if (lives[index] <= 0) continue
        active = true
        lives[index] -= delta
        const offset = index * 3
        const rgba = index * 4
        if (lives[index] <= 0) {
          positions[offset] = 10000
          positions[offset + 1] = 10000
          colourValues[rgba + 3] = 0
          continue
        }
        positions[offset] += velocities[offset] * delta * 60
        positions[offset + 1] += velocities[offset + 1] * delta * 60
        velocities[offset] *= 0.96
        velocities[offset + 1] *= 0.96
        const fade = Math.min(1, lives[index] / Math.min(0.18, maxLives[index]))
        const colour = palette.length
          ? palette[paletteIndexForSeed(colourSeeds[index], palette.length)]
          : FALLBACK_COLOUR
        // Live particles follow the palette, so they recolour as colours are chosen.
        colourValues[rgba] = colour.r
        colourValues[rgba + 1] = colour.g
        colourValues[rgba + 2] = colour.b
        colourValues[rgba + 3] = fade
      }

      geometry.attributes.position.needsUpdate = true
      geometry.attributes.color.needsUpdate = true
      renderer.render(scene, camera)
      if (active) start()
    }

    const start = () => {
      if (frame === null && !hidden) {
        previous = performance.now()
        frame = requestAnimationFrame(renderFrame)
      }
    }

    const resetMagnetic = () => {
      if (!magnetic) return
      magnetic.style.setProperty('--motion-x', '0px')
      magnetic.style.setProperty('--motion-y', '0px')
      magnetic = null
    }

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return
      const target =
        event.target instanceof Element ? event.target.closest('button, [data-magnetic]') : null
      const nextMagnetic = target instanceof HTMLElement ? target : null
      if (nextMagnetic !== magnetic) resetMagnetic()
      if (nextMagnetic) {
        magnetic = nextMagnetic
        const bounds = nextMagnetic.getBoundingClientRect()
        const x = Math.max(-4, Math.min(4, (event.clientX - bounds.left - bounds.width / 2) * 0.12))
        const y = Math.max(-3, Math.min(3, (event.clientY - bounds.top - bounds.height / 2) * 0.12))
        nextMagnetic.style.setProperty('--motion-x', `${x}px`)
        nextMagnetic.style.setProperty('--motion-y', `${y}px`)
      }

      const now = performance.now()
      if (now - lastTrail > 28) {
        lastTrail = now
        spawn(event.clientX, event.clientY, 1, 0.45)
      }
    }

    const onClick = (event: MouseEvent) => {
      const target =
        event.target instanceof Element ? event.target.closest('button, [data-magnetic]') : null
      if (target) spawn(event.clientX, event.clientY, 18, 1.6)
    }

    const onVisibilityChange = () => {
      hidden = document.hidden
      if (hidden && frame !== null) {
        cancelAnimationFrame(frame)
        frame = null
      }
    }

    resize()
    window.addEventListener('resize', resize)
    document.addEventListener('pointermove', onPointerMove, { passive: true })
    document.addEventListener('click', onClick)
    document.addEventListener('visibilitychange', onVisibilityChange)

    return () => {
      if (frame !== null) cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
      document.removeEventListener('pointermove', onPointerMove)
      document.removeEventListener('click', onClick)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      resetMagnetic()
      geometry.dispose()
      material.dispose()
      sprite?.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [reducedMotion])

  return <div className="motion-layer" ref={containerRef} aria-hidden="true" />
}
