import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import {
  defaultFrameBounds,
  getCameraPreset,
  getFrameCameraPosition,
  type CameraPreset,
  type FrameBounds,
  type Vec3,
} from './cameraPresets'
import { RenderScheduler } from './RenderScheduler'

export type WorkspaceSceneEvent =
  | { type: 'context-lost' }
  | { type: 'context-restored' }
  | { type: 'camera-change'; preset: CameraPreset | null }

export type WorkspaceSceneListener = (event: WorkspaceSceneEvent) => void

export interface SceneDiagnostics {
  renderCount: number
  pending: boolean
  disposed: boolean
}

const AXIS_LENGTH = 3.2
const GRID_SIZE = 6

export class ParametricWorkspaceScene {
  private readonly container: HTMLElement
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera: THREE.PerspectiveCamera
  private readonly controls: OrbitControls
  private readonly scheduler: RenderScheduler
  private readonly resizeObserver: ResizeObserver
  private readonly listeners = new Set<WorkspaceSceneListener>()
  private readonly selectionHelper: THREE.Box3Helper
  private selection: FrameBounds | null = null
  private renderCount = 0
  private disposed = false
  private contextLost = false

  constructor(container: HTMLElement, initialPreset: CameraPreset = 'iso') {
    this.container = container
    this.scene.background = new THREE.Color('#0e0e11')

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.domElement.style.touchAction = 'none'
    this.renderer.domElement.setAttribute(
      'aria-label',
      '3D parametric colour workspace with labelled axes',
    )
    container.appendChild(this.renderer.domElement)

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100)
    this.camera.position.fromArray(getCameraPreset(initialPreset))

    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.085
    this.controls.minDistance = 2.5
    this.controls.maxDistance = 14
    this.controls.target.set(0, 0, 0)
    this.controls.addEventListener('change', this.requestRender)

    this.createGrid()
    this.createAxes()
    this.createOrigin()

    this.selectionHelper = new THREE.Box3Helper(
      new THREE.Box3(),
      new THREE.Color('#d7ff5f'),
    )
    this.selectionHelper.visible = false
    this.scene.add(this.selectionHelper)

    this.scheduler = new RenderScheduler(this.renderFrame)
    this.resizeObserver = new ResizeObserver(this.resize)
    this.resizeObserver.observe(container)
    this.renderer.domElement.addEventListener(
      'webglcontextlost',
      this.onContextLost,
      false,
    )
    this.renderer.domElement.addEventListener(
      'webglcontextrestored',
      this.onContextRestored,
      false,
    )

    this.resize()
    this.update()
  }

  private createTextSprite(text: string, colour: string) {
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 96
    const context = canvas.getContext('2d')
    if (!context) return null
    context.clearRect(0, 0, canvas.width, canvas.height)
    context.fillStyle = colour
    context.font = '600 40px Arial, sans-serif'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillText(text, canvas.width / 2, canvas.height / 2)
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    const material = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: false,
    })
    const sprite = new THREE.Sprite(material)
    sprite.scale.set(0.92, 0.345, 1)
    sprite.renderOrder = 5
    this.scene.add(sprite)
    return sprite
  }

  private createGrid() {
    const grid = new THREE.GridHelper(GRID_SIZE, GRID_SIZE, 0x4b4b55, 0x28282f)
    grid.rotation.x = Math.PI / 2
    grid.position.z = -2.5
    const materials = Array.isArray(grid.material) ? grid.material : [grid.material]
    materials.forEach((material) => {
      material.transparent = true
      material.opacity = 0.42
      material.depthWrite = false
    })
    this.scene.add(grid)
  }

  private createAxes() {
    const axes: Array<{
      direction: THREE.Vector3
      colour: number
      cssColour: string
      label: string
    }> = [
      {
        direction: new THREE.Vector3(1, 0, 0),
        colour: 0xff6b6b,
        cssColour: '#ff8b8b',
        label: 'X · a',
      },
      {
        direction: new THREE.Vector3(0, 1, 0),
        colour: 0x7dff9b,
        cssColour: '#9affae',
        label: 'Y · b',
      },
      {
        direction: new THREE.Vector3(0, 0, 1),
        colour: 0x74a7ff,
        cssColour: '#9bbcff',
        label: 'Z · L',
      },
    ]

    axes.forEach((axis) => {
      const arrow = new THREE.ArrowHelper(
        axis.direction,
        new THREE.Vector3(),
        AXIS_LENGTH,
        axis.colour,
        0.24,
        0.12,
      )
      const lineMaterials = Array.isArray(arrow.line.material)
        ? arrow.line.material
        : [arrow.line.material]
      const coneMaterials = Array.isArray(arrow.cone.material)
        ? arrow.cone.material
        : [arrow.cone.material]
      lineMaterials.forEach((material) => {
        material.depthTest = false
      })
      coneMaterials.forEach((material) => {
        material.depthTest = false
      })
      arrow.renderOrder = 4
      this.scene.add(arrow)

      const label = this.createTextSprite(axis.label, axis.cssColour)
      label?.position.copy(axis.direction).multiplyScalar(AXIS_LENGTH + 0.36)
    })

    const tickGeometry = new THREE.BoxGeometry(0.085, 0.085, 0.085)
    const tickMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff })
    const ticks = new THREE.InstancedMesh(tickGeometry, tickMaterial, 18)
    const matrix = new THREE.Matrix4()
    let instance = 0
    axes.forEach((axis) => {
      ;[-3, -2, -1, 1, 2, 3].forEach((value) => {
        matrix.makeTranslation(
          axis.direction.x * value,
          axis.direction.y * value,
          axis.direction.z * value,
        )
        ticks.setMatrixAt(instance, matrix)
        ticks.setColorAt(instance, new THREE.Color(axis.colour))
        instance += 1
      })
    })
    ticks.instanceMatrix.needsUpdate = true
    if (ticks.instanceColor) ticks.instanceColor.needsUpdate = true
    ticks.renderOrder = 4
    this.scene.add(ticks)
  }

  private createOrigin() {
    const geometry = new THREE.SphereGeometry(0.075, 20, 20)
    const material = new THREE.MeshBasicMaterial({ color: 0xf7f4ee })
    const marker = new THREE.Mesh(geometry, material)
    marker.renderOrder = 5
    this.scene.add(marker)

    const ringGeometry = new THREE.RingGeometry(0.13, 0.17, 32)
    const ringMaterial = new THREE.MeshBasicMaterial({
      color: 0xf7f4ee,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthTest: false,
    })
    const ring = new THREE.Mesh(ringGeometry, ringMaterial)
    ring.renderOrder = 5
    this.scene.add(ring)
  }

  private readonly renderFrame = () => {
    if (this.disposed || this.contextLost) return false
    const controlsChanged = this.controls.update()
    this.renderer.render(this.scene, this.camera)
    this.renderCount += 1
    return controlsChanged
  }

  private readonly requestRender = () => {
    if (!this.disposed && !this.contextLost) this.scheduler.request()
  }

  private readonly resize = () => {
    if (this.disposed) return
    const width = this.container.clientWidth
    const height = this.container.clientHeight
    if (!width || !height) return
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.requestRender()
  }

  private readonly onContextLost = (event: Event) => {
    event.preventDefault()
    this.contextLost = true
    this.scheduler.cancel()
    this.emit({ type: 'context-lost' })
  }

  private readonly onContextRestored = () => {
    this.contextLost = false
    this.resize()
    this.emit({ type: 'context-restored' })
  }

  private emit(event: WorkspaceSceneEvent) {
    this.listeners.forEach((listener) => listener(event))
  }

  subscribe(listener: WorkspaceSceneListener) {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  update() {
    this.requestRender()
  }

  setCameraPreset(preset: CameraPreset) {
    if (this.disposed || this.contextLost) return
    this.controls.target.set(0, 0, 0)
    this.camera.position.fromArray(getCameraPreset(preset))
    this.camera.lookAt(this.controls.target)
    this.controls.update()
    this.emit({ type: 'camera-change', preset })
    this.requestRender()
  }

  setSelection(bounds: FrameBounds | null) {
    if (this.disposed) return
    this.selection = bounds
      ? {
          min: [...bounds.min],
          max: [...bounds.max],
        }
      : null
    if (this.selection) {
      this.selectionHelper.box.min.fromArray(this.selection.min)
      this.selectionHelper.box.max.fromArray(this.selection.max)
      this.selectionHelper.visible = true
    } else {
      this.selectionHelper.visible = false
    }
    this.requestRender()
  }

  frameSelection(bounds: FrameBounds = this.selection ?? defaultFrameBounds) {
    if (this.disposed || this.contextLost) return
    const center: Vec3 = [
      (bounds.min[0] + bounds.max[0]) / 2,
      (bounds.min[1] + bounds.max[1]) / 2,
      (bounds.min[2] + bounds.max[2]) / 2,
    ]
    const currentDirection: Vec3 = [
      this.camera.position.x - this.controls.target.x,
      this.camera.position.y - this.controls.target.y,
      this.camera.position.z - this.controls.target.z,
    ]
    const direction =
      Math.hypot(...currentDirection) > 0.001
        ? currentDirection
        : getCameraPreset('iso')
    this.controls.target.fromArray(center)
    this.camera.position.fromArray(
      getFrameCameraPosition(
        bounds,
        direction,
        this.camera.fov,
        this.camera.aspect,
      ),
    )
    this.camera.lookAt(this.controls.target)
    this.controls.update()
    this.emit({ type: 'camera-change', preset: null })
    this.requestRender()
  }

  getDiagnostics(): SceneDiagnostics {
    return {
      renderCount: this.renderCount,
      pending: this.scheduler.pending,
      disposed: this.disposed,
    }
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.scheduler.dispose()
    this.resizeObserver.disconnect()
    this.controls.removeEventListener('change', this.requestRender)
    this.controls.dispose()
    this.renderer.domElement.removeEventListener(
      'webglcontextlost',
      this.onContextLost,
      false,
    )
    this.renderer.domElement.removeEventListener(
      'webglcontextrestored',
      this.onContextRestored,
      false,
    )

    const geometries = new Set<THREE.BufferGeometry>()
    const materials = new Set<THREE.Material>()
    const textures = new Set<THREE.Texture>()
    this.scene.traverse((object) => {
      const renderable = object as THREE.Mesh
      if (renderable.geometry) geometries.add(renderable.geometry)
      const objectMaterials = Array.isArray(renderable.material)
        ? renderable.material
        : renderable.material
          ? [renderable.material]
          : []
      objectMaterials.forEach((material) => {
        materials.add(material)
        Object.values(material).forEach((value) => {
          if (value instanceof THREE.Texture) textures.add(value)
        })
      })
    })
    geometries.forEach((geometry) => geometry.dispose())
    materials.forEach((material) => material.dispose())
    textures.forEach((texture) => texture.dispose())

    this.listeners.clear()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}
