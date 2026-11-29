import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js'
import { getSamplerBounds, getSamplerCurvePoints, getSamplerSamplePoints } from '../core/sampler'
import type {
  CorrectionVector,
  GamutSlicePlane,
  PlateColor,
  SamplerState,
  SamplerTransform,
} from '../core/types'
import {
  type CameraPreset,
  defaultFrameBounds,
  type FrameBounds,
  getCameraPreset,
  getFrameCameraPosition,
  type Vec3,
} from './cameraPresets'
import { RenderScheduler } from './RenderScheduler'

export type WorkspaceSceneEvent =
  | { type: 'context-lost' }
  | { type: 'context-restored' }
  | { type: 'camera-change'; preset: CameraPreset | null }
  | { type: 'transform-start' }
  | { type: 'transform-change'; transform: SamplerTransform }
  | { type: 'transform-end'; transform: SamplerTransform }
  | { type: 'marker-hover'; index: number | null; x: number; y: number }

export type WorkspaceSceneListener = (event: WorkspaceSceneEvent) => void

export interface SceneDiagnostics {
  renderCount: number
  pending: boolean
  disposed: boolean
  markerCount: number
  samplerKind: SamplerState['kind'] | null
  gamutSliceCount: number
  correctionVectorCount: number
  pixelRatio: number
  curveSegments: number
  hidden: boolean
  pulsing: boolean
}

const AXIS_LENGTH = 3.2
const GRID_SIZE = 6
const MAX_MARKERS = 9
const CURVE_SEGMENTS = 128

export class ParametricWorkspaceScene {
  private readonly container: HTMLElement
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera: THREE.PerspectiveCamera
  private readonly controls: OrbitControls
  private readonly transformControls: TransformControls
  private readonly scheduler: RenderScheduler
  private readonly resizeObserver: ResizeObserver
  private readonly listeners = new Set<WorkspaceSceneListener>()
  private readonly selectionHelper: THREE.Box3Helper
  private readonly samplerGroup = new THREE.Group()
  private readonly gamutGroup = new THREE.Group()
  private readonly correctionLines: THREE.LineSegments<
    THREE.BufferGeometry,
    THREE.LineBasicMaterial
  >
  private readonly markerColor = new THREE.Color()
  private readonly instanceMatrix = new THREE.Matrix4()
  private readonly raycaster = new THREE.Raycaster()
  private readonly pointer = new THREE.Vector2()
  private readonly projectedMarker = new THREE.Vector3()
  private hoveredMarker: number | null = null
  private orbiting = false
  private hidden = false
  private gamutSlices: GamutSlicePlane[] | null = null
  private gamutSliceCount = 0
  private correctionVectorCount = 0
  private readonly curveLine: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>
  private readonly markers: THREE.InstancedMesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>
  private readonly markerLabels: THREE.Sprite[] = []
  private sampler: SamplerState | null = null
  private selection: FrameBounds | null = null
  private renderCount = 0
  private disposed = false
  private contextLost = false
  private transformDragging = false
  private reducedMotion = false
  private pulseStart = 0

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
    this.controls.addEventListener('start', this.onOrbitStart)
    this.controls.addEventListener('end', this.onOrbitEnd)

    this.createGrid()
    this.createAxes()
    this.createOrigin()

    this.selectionHelper = new THREE.Box3Helper(new THREE.Box3(), new THREE.Color('#d7ff5f'))
    this.selectionHelper.visible = false
    this.scene.add(this.selectionHelper)

    this.scene.add(this.samplerGroup)
    this.samplerGroup.add(this.gamutGroup)
    const curveGeometry = new THREE.BufferGeometry()
    curveGeometry.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array((CURVE_SEGMENTS + 1) * 3), 3),
    )
    const curveMaterial = new THREE.LineBasicMaterial({
      color: '#f7f4ee',
      transparent: true,
      opacity: 0.92,
      depthTest: false,
    })
    this.curveLine = new THREE.Line(curveGeometry, curveMaterial)
    this.curveLine.renderOrder = 4
    this.curveLine.frustumCulled = false
    this.samplerGroup.add(this.curveLine)

    const markerGeometry = new THREE.SphereGeometry(0.065, 16, 16)
    const markerMaterial = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 1,
    })
    this.markers = new THREE.InstancedMesh(markerGeometry, markerMaterial, MAX_MARKERS)
    this.markers.count = 0
    this.markers.renderOrder = 5
    this.markers.frustumCulled = false
    this.samplerGroup.add(this.markers)

    for (let index = 0; index < MAX_MARKERS; index += 1) {
      const label = this.createTextSprite(
        String(index + 1),
        '#f7f4ee',
        this.samplerGroup,
        0.42,
        0.16,
      )
      if (label) {
        label.visible = false
        this.markerLabels.push(label)
      }
    }

    const correctionGeometry = new THREE.BufferGeometry()
    correctionGeometry.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(MAX_MARKERS * 2 * 3), 3),
    )
    correctionGeometry.setDrawRange(0, 0)
    const correctionMaterial = new THREE.LineBasicMaterial({
      color: '#ff5c8a',
      transparent: true,
      opacity: 0.95,
      depthTest: false,
    })
    this.correctionLines = new THREE.LineSegments(correctionGeometry, correctionMaterial)
    this.correctionLines.renderOrder = 7
    this.correctionLines.frustumCulled = false
    this.samplerGroup.add(this.correctionLines)

    this.transformControls = new TransformControls(this.camera, this.renderer.domElement)
    this.transformControls.setSize(0.72)
    this.transformControls.attach(this.samplerGroup)
    this.scene.add(this.transformControls.getHelper())
    this.transformControls.addEventListener('dragging-changed', this.onTransformDragging)
    this.transformControls.addEventListener('objectChange', this.onTransformObjectChange)

    this.scheduler = new RenderScheduler(this.renderFrame)
    this.resizeObserver = new ResizeObserver(this.resize)
    this.resizeObserver.observe(container)
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost, false)
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestored, false)
    this.renderer.domElement.addEventListener('pointermove', this.onPointerMove, false)
    this.renderer.domElement.addEventListener('pointerleave', this.onPointerLeave, false)
    document.addEventListener('visibilitychange', this.onVisibilityChange, false)
    this.hidden = document.hidden

    this.resize()
    this.update()
  }

  private createTextSprite(
    text: string,
    colour: string,
    parent: THREE.Object3D = this.scene,
    width = 0.92,
    height = 0.345,
  ) {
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
    sprite.scale.set(width, height, 1)
    sprite.renderOrder = 6
    parent.add(sprite)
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

  private getTransform(): SamplerTransform {
    return {
      position: [
        this.samplerGroup.position.x,
        this.samplerGroup.position.y,
        this.samplerGroup.position.z,
      ],
      rotation: [
        THREE.MathUtils.radToDeg(this.samplerGroup.rotation.x),
        THREE.MathUtils.radToDeg(this.samplerGroup.rotation.y),
        THREE.MathUtils.radToDeg(this.samplerGroup.rotation.z),
      ],
      scale: this.samplerGroup.scale.x,
    }
  }

  private applyTransform(transform: SamplerTransform) {
    this.samplerGroup.position.fromArray(transform.position)
    this.samplerGroup.rotation.set(
      THREE.MathUtils.degToRad(transform.rotation[0]),
      THREE.MathUtils.degToRad(transform.rotation[1]),
      THREE.MathUtils.degToRad(transform.rotation[2]),
    )
    this.samplerGroup.scale.setScalar(transform.scale)
  }

  private readonly onTransformDragging = (event: { value: unknown }) => {
    const dragging = Boolean(event.value)
    this.transformDragging = dragging
    this.controls.enabled = !dragging
    if (dragging) {
      this.clearMarkerHover()
      this.emit({ type: 'transform-start' })
    } else {
      this.emit({ type: 'transform-end', transform: this.getTransform() })
    }
    this.requestRender()
  }

  private readonly onTransformObjectChange = () => {
    if (!this.sampler) return
    const transform = this.getTransform()
    this.sampler = { ...this.sampler, transform }
    this.emit({ type: 'transform-change', transform })
    this.requestRender()
  }

  private readonly onOrbitStart = () => {
    this.orbiting = true
    this.clearMarkerHover()
  }

  private readonly onOrbitEnd = () => {
    this.orbiting = false
  }

  private clearMarkerHover() {
    if (this.hoveredMarker === null) return
    this.hoveredMarker = null
    this.renderer.domElement.style.cursor = 'move'
    this.emit({ type: 'marker-hover', index: null, x: 0, y: 0 })
  }

  private emitMarkerHover(index: number) {
    this.markers.getMatrixAt(index, this.instanceMatrix)
    this.projectedMarker.setFromMatrixPosition(this.instanceMatrix)
    this.samplerGroup.localToWorld(this.projectedMarker)
    this.projectedMarker.project(this.camera)
    const x = (this.projectedMarker.x * 0.5 + 0.5) * this.container.clientWidth
    const y =
      (-this.projectedMarker.y * 0.5 + 0.5) * this.container.clientHeight + this.container.offsetTop
    this.hoveredMarker = index
    this.renderer.domElement.style.cursor = 'pointer'
    this.startPulse()
    this.emit({ type: 'marker-hover', index, x, y })
  }

  private readonly onPointerMove = (event: PointerEvent) => {
    if (this.transformDragging || this.orbiting || this.contextLost) return
    const bounds = this.renderer.domElement.getBoundingClientRect()
    this.pointer.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1
    this.pointer.y = -((event.clientY - bounds.top) / bounds.height) * 2 + 1
    this.raycaster.setFromCamera(this.pointer, this.camera)
    const hit = this.raycaster.intersectObject(this.markers)[0]
    const index = hit?.instanceId
    if (typeof index !== 'number') {
      this.clearMarkerHover()
      return
    }
    if (index !== this.hoveredMarker) this.emitMarkerHover(index)
  }

  private readonly onPointerLeave = () => {
    this.clearMarkerHover()
  }

  private readonly onVisibilityChange = () => {
    this.hidden = document.hidden
    if (this.hidden) {
      this.scheduler.cancel()
      this.clearMarkerHover()
    } else {
      this.requestRender()
    }
  }

  private startPulse() {
    if (this.reducedMotion || this.disposed || this.contextLost) return
    this.pulseStart = performance.now()
    this.requestRender()
  }

  setReducedMotion(reduced: boolean) {
    this.reducedMotion = reduced
    if (reduced) {
      this.pulseStart = 0
      this.curveLine.material.opacity = 0.92
      this.markers.material.opacity = 1
      this.correctionLines.material.opacity = 0.95
    }
  }

  private readonly renderFrame = () => {
    if (this.disposed || this.contextLost || this.hidden) return false
    const controlsChanged = this.controls.update()
    let pulsing = false
    if (this.pulseStart > 0) {
      const progress = (performance.now() - this.pulseStart) / 420
      if (progress >= 1) {
        this.pulseStart = 0
        this.curveLine.material.opacity = 0.92
        this.markers.material.opacity = 1
        this.correctionLines.material.opacity = 0.95
      } else {
        pulsing = true
        const pulse = Math.sin(progress * Math.PI)
        this.curveLine.material.opacity = 0.72 + pulse * 0.28
        this.markers.material.opacity = 0.78 + pulse * 0.22
        this.correctionLines.material.opacity = 0.6 + pulse * 0.4
      }
    }
    this.renderer.render(this.scene, this.camera)
    this.renderCount += 1
    return controlsChanged || pulsing
  }

  private readonly requestRender = () => {
    if (!this.disposed && !this.contextLost && !this.hidden) this.scheduler.request()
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
    this.listeners.forEach((listener) => {
      listener(event)
    })
  }

  subscribe(listener: WorkspaceSceneListener) {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  update() {
    this.requestRender()
  }

  private clearGamutSlices() {
    const children = [...this.gamutGroup.children]
    children.forEach((child) => {
      child.traverse((object) => {
        const renderable = object as THREE.Mesh
        renderable.geometry?.dispose()
        const materials = Array.isArray(renderable.material)
          ? renderable.material
          : renderable.material
            ? [renderable.material]
            : []
        materials.forEach((material) => {
          material.dispose()
        })
      })
      this.gamutGroup.remove(child)
    })
    this.gamutSliceCount = 0
  }

  private updateGamutSlices(slices: GamutSlicePlane[]) {
    this.clearGamutSlices()
    this.gamutSlices = slices
    slices.forEach((slice) => {
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(slice.positions.flat(), 3))
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(slice.colors.flat(), 3))
      geometry.setIndex(slice.indices)
      geometry.computeBoundingSphere()
      const material = new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.2,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
      const mesh = new THREE.Mesh(geometry, material)
      mesh.renderOrder = 2
      this.gamutGroup.add(mesh)
      this.gamutSliceCount += 1
    })
  }

  private updateCorrectionVectors(vectors: CorrectionVector[]) {
    const positions = this.correctionLines.geometry.attributes.position as THREE.BufferAttribute
    vectors.forEach((vector, index) => {
      positions.setXYZ(index * 2, ...vector.from)
      positions.setXYZ(index * 2 + 1, ...vector.to)
    })
    positions.needsUpdate = true
    this.correctionLines.geometry.setDrawRange(0, vectors.length * 2)
    this.correctionLines.geometry.computeBoundingSphere()
    this.correctionVectorCount = vectors.length
  }

  setSampler(
    sampler: SamplerState,
    colors: PlateColor[],
    gamutSlices: GamutSlicePlane[],
    correctionVectors: CorrectionVector[],
  ) {
    if (this.disposed) return
    this.sampler = sampler
    const curvePoints = getSamplerCurvePoints(sampler, CURVE_SEGMENTS)
    const positions = this.curveLine.geometry.attributes.position as THREE.BufferAttribute
    curvePoints.forEach((point, index) => {
      positions.setXYZ(index, point[0], point[1], point[2])
    })
    positions.needsUpdate = true
    this.curveLine.geometry.setDrawRange(0, curvePoints.length)

    const localSampler: SamplerState = {
      ...sampler,
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: 1 },
    }
    const samplePoints = getSamplerSamplePoints(localSampler)
    samplePoints.forEach((point, index) => {
      this.instanceMatrix.makeTranslation(point[0], point[1], point[2])
      this.markers.setMatrixAt(index, this.instanceMatrix)
      const color = colors[index]
      if (color) {
        this.markerColor.set(color.hex)
        this.markers.setColorAt(index, this.markerColor)
      }
      const label = this.markerLabels[index]
      if (label) {
        label.position.set(point[0], point[1] + 0.14, point[2])
        label.visible = true
      }
    })
    this.markers.count = samplePoints.length
    this.markers.instanceMatrix.needsUpdate = true
    if (this.markers.instanceColor) this.markers.instanceColor.needsUpdate = true
    this.markerLabels.forEach((label, index) => {
      label.visible = index < samplePoints.length
    })

    if (gamutSlices !== this.gamutSlices) this.updateGamutSlices(gamutSlices)
    this.updateCorrectionVectors(correctionVectors)

    if (!this.transformDragging) this.applyTransform(sampler.transform)
    if (this.hoveredMarker !== null) {
      if (this.hoveredMarker < this.markers.count) this.emitMarkerHover(this.hoveredMarker)
      else this.clearMarkerHover()
    }
    this.startPulse()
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

  frameSelection(bounds?: FrameBounds) {
    if (this.disposed || this.contextLost) return
    const frameBounds =
      bounds ??
      this.selection ??
      (this.sampler ? getSamplerBounds(this.sampler) : defaultFrameBounds)
    const center: Vec3 = [
      (frameBounds.min[0] + frameBounds.max[0]) / 2,
      (frameBounds.min[1] + frameBounds.max[1]) / 2,
      (frameBounds.min[2] + frameBounds.max[2]) / 2,
    ]
    const currentDirection: Vec3 = [
      this.camera.position.x - this.controls.target.x,
      this.camera.position.y - this.controls.target.y,
      this.camera.position.z - this.controls.target.z,
    ]
    const direction =
      Math.hypot(...currentDirection) > 0.001 ? currentDirection : getCameraPreset('iso')
    this.controls.target.fromArray(center)
    this.camera.position.fromArray(
      getFrameCameraPosition(frameBounds, direction, this.camera.fov, this.camera.aspect),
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
      markerCount: this.markers.count,
      samplerKind: this.sampler?.kind ?? null,
      gamutSliceCount: this.gamutSliceCount,
      correctionVectorCount: this.correctionVectorCount,
      pixelRatio: this.renderer.getPixelRatio(),
      curveSegments: CURVE_SEGMENTS,
      hidden: this.hidden,
      pulsing: this.pulseStart > 0,
    }
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.scheduler.dispose()
    this.resizeObserver.disconnect()
    this.controls.removeEventListener('change', this.requestRender)
    this.controls.removeEventListener('start', this.onOrbitStart)
    this.controls.removeEventListener('end', this.onOrbitEnd)
    this.controls.dispose()
    this.transformControls.detach()
    this.transformControls.dispose()
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost, false)
    this.renderer.domElement.removeEventListener(
      'webglcontextrestored',
      this.onContextRestored,
      false,
    )
    this.renderer.domElement.removeEventListener('pointermove', this.onPointerMove, false)
    this.renderer.domElement.removeEventListener('pointerleave', this.onPointerLeave, false)
    document.removeEventListener('visibilitychange', this.onVisibilityChange, false)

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
    geometries.forEach((geometry) => {
      geometry.dispose()
    })
    materials.forEach((material) => {
      material.dispose()
    })
    textures.forEach((texture) => {
      texture.dispose()
    })

    this.listeners.clear()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}
