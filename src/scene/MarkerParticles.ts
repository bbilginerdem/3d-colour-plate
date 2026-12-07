import * as THREE from 'three'
import { createParticleSprite } from './particleSprite'

const TAU = Math.PI * 2

/**
 * Short-lived particles shed by the sample markers, in the markers' own
 * colours. All buffers are allocated once; `step` never allocates.
 */
export class MarkerParticles {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>
  private readonly capacity: number
  private readonly positions: Float32Array
  private readonly colours: Float32Array
  private readonly velocities: Float32Array
  private readonly lives: Float32Array
  private readonly maxLives: Float32Array
  private readonly sprite: THREE.Texture | null
  private cursor = 0
  private alive = 0

  constructor(capacity = 240) {
    this.capacity = capacity
    this.positions = new Float32Array(capacity * 3)
    this.colours = new Float32Array(capacity * 4)
    this.velocities = new Float32Array(capacity * 3)
    this.lives = new Float32Array(capacity)
    this.maxLives = new Float32Array(capacity)

    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3))
    geometry.setAttribute('color', new THREE.BufferAttribute(this.colours, 4))
    this.sprite = createParticleSprite()
    const material = new THREE.PointsMaterial({
      size: 7,
      map: this.sprite,
      vertexColors: true,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      sizeAttenuation: false,
    })
    this.points = new THREE.Points(geometry, material)
    this.points.frustumCulled = false
    this.points.renderOrder = 6
    this.points.visible = false
  }

  get active() {
    return this.alive > 0
  }

  /** Emits `count` particles from a point; colour components are linear RGB. */
  emit(
    x: number,
    y: number,
    z: number,
    red: number,
    green: number,
    blue: number,
    count: number,
    speed: number,
  ) {
    for (let particle = 0; particle < count; particle += 1) {
      const slot = this.cursor
      this.cursor = (this.cursor + 1) % this.capacity
      if (this.lives[slot] <= 0) this.alive += 1
      const azimuth = Math.random() * TAU
      const lift = Math.random() * 2 - 1
      const planar = Math.sqrt(1 - lift * lift)
      const velocity = speed * (0.4 + Math.random() * 0.6)
      const offset = slot * 3
      this.positions[offset] = x
      this.positions[offset + 1] = y
      this.positions[offset + 2] = z
      this.velocities[offset] = Math.cos(azimuth) * planar * velocity
      this.velocities[offset + 1] = Math.sin(azimuth) * planar * velocity
      this.velocities[offset + 2] = lift * velocity
      const colour = slot * 4
      this.colours[colour] = red
      this.colours[colour + 1] = green
      this.colours[colour + 2] = blue
      this.colours[colour + 3] = 1
      this.maxLives[slot] = 0.55 + Math.random() * 0.5
      this.lives[slot] = this.maxLives[slot]
    }
    this.points.visible = true
    this.points.geometry.attributes.position.needsUpdate = true
    this.points.geometry.attributes.color.needsUpdate = true
  }

  /** Advances the particles by `delta` seconds; returns true while any are alive. */
  step(delta: number) {
    if (this.alive === 0) return false
    const damping = Math.exp(-2.4 * delta)
    for (let slot = 0; slot < this.capacity; slot += 1) {
      if (this.lives[slot] <= 0) continue
      this.lives[slot] -= delta
      const colour = slot * 4
      if (this.lives[slot] <= 0) {
        this.colours[colour + 3] = 0
        this.alive -= 1
        continue
      }
      const offset = slot * 3
      this.positions[offset] += this.velocities[offset] * delta
      this.positions[offset + 1] += this.velocities[offset + 1] * delta
      this.positions[offset + 2] += this.velocities[offset + 2] * delta
      this.velocities[offset] *= damping
      this.velocities[offset + 1] *= damping
      this.velocities[offset + 2] *= damping
      this.colours[colour + 3] = Math.min(1, (this.lives[slot] / this.maxLives[slot]) * 1.6)
    }
    this.points.geometry.attributes.position.needsUpdate = true
    this.points.geometry.attributes.color.needsUpdate = true
    if (this.alive === 0) this.points.visible = false
    return this.alive > 0
  }

  clear() {
    this.lives.fill(0)
    for (let slot = 0; slot < this.capacity; slot += 1) this.colours[slot * 4 + 3] = 0
    this.alive = 0
    this.points.visible = false
    this.points.geometry.attributes.color.needsUpdate = true
  }

  dispose() {
    this.points.geometry.dispose()
    this.points.material.dispose()
    this.sprite?.dispose()
  }
}
