import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js'
import { buffersDiffer, easeInOutCubic, lerpInto, tweenProgress } from '../core/motion'
import {
  getSamplerBounds,
  getSamplerCurvePoints,
  getSamplerSamplePoints,
  isSamplerClosed,
} from '../core/sampler'
import type {
  CorrectionVector,
  GamutSlicePlane,
  PlateColor,
  SamplerState,
  SamplerTransform,
} from '../core/types'
import {
  constrainSamplerToVolume,
  translateSamplerOnVolume,
  VOLUME_SHAPE_SCALE,
  type VolumeRanges,
} from '../core/volume'
import { ColourVolumeField } from './ColourVolumeField'
import {
  type CameraPreset,
  defaultFrameBounds,
  type FrameBounds,
  getCameraPreset,
  getFrameCameraPosition,
  type Vec3,
} from './cameraPresets'
import { MarkerParticles } from './MarkerParticles'
import { RenderScheduler } from './RenderScheduler'
import { type GizmoMode, SAMPLER_EULER_ORDER } from './samplerPose'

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
  samplerField: SamplerState['field'] | null
  volumeVisible: boolean
  directDragging: boolean
  gamutSliceCount: number
  correctionVectorCount: number
  pixelRatio: number
  curveSegments: number
  hidden: boolean
  pulsing: boolean
  tweening: boolean
}

const AXIS_LENGTH = 3.2
const GRID_SIZE = 6
const MAX_MARKERS = 9
const CURVE_SEGMENTS = 128
const VOLUME_HALF_WIDTH = 2.2
const VOLUME_HALF_HEIGHT = 1.6
const VOLUME_HALF_DEPTH = 1.2
const VOLUME_DEPTH = 0.06
// Scene units travelled per unit of sampler position, per axis.
const VOLUME_DRAG_X = VOLUME_HALF_WIDTH * VOLUME_SHAPE_SCALE
const VOLUME_DRAG_Y = VOLUME_HALF_HEIGHT * VOLUME_SHAPE_SCALE
const VOLUME_DRAG_Z = VOLUME_HALF_DEPTH * VOLUME_SHAPE_SCALE
const SHAPE_FILL_OPACITY = 0.07
/** Duration of the transition between two sampler or camera states. */
const TWEEN_MS = 520
/** Updates arriving faster than this are a live gesture and apply without a transition. */
const STREAM_GAP_MS = 140
/** Particles each marker sheds on a discrete change, and the trail rate during live gestures. */
const BURST_PARTICLES = 6
const TRAIL_INTERVAL_MS = 80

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
  private readonly graphGroup = new THREE.Group()
  // Maps the normalised colour volume (±1 per axis) to its box in the scene, so the
  // sampler below it is positioned, rotated and scaled exactly as core samples it.
  private readonly volumeFrame = new THREE.Group()
  private readonly samplerTransformGroup = new THREE.Group()
  private readonly samplerGroup = new THREE.Group()
  private readonly gamutGroup = new THREE.Group()
  private readonly volumeField = new ColourVolumeField()
  private readonly shapeMesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private readonly dragPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -VOLUME_DEPTH)
  private readonly dragNormal = new THREE.Vector3()
  private readonly dragCenter = new THREE.Vector3()
  private readonly dragPoint = new THREE.Vector3()
  private volumeDrag: {
    pointerId: number
    startPoint: THREE.Vector3
    startClientY: number
    startTransform: SamplerTransform
    depthOnly: boolean
  } | null = null
  private samplerGeometrySignature = ''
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
  private readonly graphAxisLabels: THREE.Sprite[] = []
  private readonly volumeAxisLabels: THREE.Sprite[] = []
  private sampler: SamplerState | null = null
  private selection: FrameBounds | null = null
  private renderCount = 0
  private disposed = false
  private contextLost = false
  private transformDragging = false
  private reducedMotion = false
  private pulseStart = 0
  // Transition buffers are allocated once; the frame loop only blends between them.
  private readonly curveFrom = new Float32Array((CURVE_SEGMENTS + 1) * 3)
  private readonly curveTo = new Float32Array((CURVE_SEGMENTS + 1) * 3)
  private readonly markerFrom = new Float32Array(MAX_MARKERS * 3)
  private readonly markerTo = new Float32Array(MAX_MARKERS * 3)
  private readonly markerNow = new Float32Array(MAX_MARKERS * 3)
  private readonly colourFrom = new Float32Array(MAX_MARKERS * 3)
  private readonly colourTo = new Float32Array(MAX_MARKERS * 3)
  private readonly colourNow = new Float32Array(MAX_MARKERS * 3)
  private readonly markerScaleFrom = new Float32Array(MAX_MARKERS)
  private readonly markerScaleNow = new Float32Array(MAX_MARKERS)
  private readonly groupFromPosition = new THREE.Vector3()
  private readonly groupToPosition = new THREE.Vector3()
  private readonly groupFromQuaternion = new THREE.Quaternion()
  private readonly groupToQuaternion = new THREE.Quaternion()
  private readonly frameFromScale = new THREE.Vector3(1, 1, 1)
  private readonly frameToScale = new THREE.Vector3(1, 1, 1)
  private groupFromScale = 1
  private groupToScale = 1
  private tweenStart = 0
  private tweenCurve = false
  private tweenTransform = false
  private tweenShapeFill = false
  private curveCount = 0
  private lastSamplerUpdate = 0
  private readonly cameraFromDirection = new THREE.Vector3()
  private readonly cameraToDirection = new THREE.Vector3()
  private readonly cameraDirection = new THREE.Vector3()
  private readonly cameraArc = new THREE.Quaternion()
  private readonly cameraStep = new THREE.Quaternion()
  private readonly cameraFromTarget = new THREE.Vector3()
  private readonly cameraToTarget = new THREE.Vector3()
  private cameraFromDistance = 1
  private cameraToDistance = 1
  private cameraTweenStart = 0
  private readonly particles = new MarkerParticles()
  private particleTime = 0
  private lastTrail = 0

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

    this.scene.add(this.graphGroup)
    this.scene.add(this.volumeField.group)
    this.samplerTransformGroup.rotation.order = SAMPLER_EULER_ORDER
    this.scene.add(this.volumeFrame)
    this.volumeFrame.add(this.samplerTransformGroup)
    this.samplerTransformGroup.add(this.samplerGroup)

    this.createGrid()
    this.createAxes()
    this.createOrigin()

    this.selectionHelper = new THREE.Box3Helper(new THREE.Box3(), new THREE.Color('#d7ff5f'))
    this.selectionHelper.visible = false
    this.scene.add(this.selectionHelper)

    this.shapeMesh = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshBasicMaterial({
        color: '#f7f4ee',
        transparent: true,
        opacity: SHAPE_FILL_OPACITY,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    )
    this.shapeMesh.renderOrder = 2
    this.samplerGroup.add(this.shapeMesh)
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
    this.samplerGroup.add(this.particles.points)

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
    this.transformControls.attach(this.samplerTransformGroup)
    this.scene.add(this.transformControls.getHelper())
    this.transformControls.addEventListener('dragging-changed', this.onTransformDragging)
    this.transformControls.addEventListener('objectChange', this.onTransformObjectChange)

    this.scheduler = new RenderScheduler(this.renderFrame)
    this.resizeObserver = new ResizeObserver(this.resize)
    this.resizeObserver.observe(container)
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost, false)
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestored, false)
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown, true)
    this.renderer.domElement.addEventListener('pointermove', this.onPointerMove, false)
    this.renderer.domElement.addEventListener('pointerup', this.onPointerUp, true)
    this.renderer.domElement.addEventListener('pointercancel', this.onPointerUp, true)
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
    this.graphGroup.add(grid)
  }

  private createAxes() {
    const axes: Array<{
      direction: THREE.Vector3
      colour: number
      cssColour: string
      label: string
      volumeLabel: string
    }> = [
      {
        direction: new THREE.Vector3(1, 0, 0),
        colour: 0xff6b6b,
        cssColour: '#ff8b8b',
        label: 'X · a',
        volumeLabel: 'X · Hue',
      },
      {
        direction: new THREE.Vector3(0, 1, 0),
        colour: 0x7dff9b,
        cssColour: '#9affae',
        label: 'Y · b',
        volumeLabel: 'Y · Lightness',
      },
      {
        direction: new THREE.Vector3(0, 0, 1),
        colour: 0x74a7ff,
        cssColour: '#9bbcff',
        label: 'Z · L',
        volumeLabel: 'Z · Chroma',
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
      this.graphGroup.add(arrow)

      const label = this.createTextSprite(axis.label, axis.cssColour, this.graphGroup)
      label?.position.copy(axis.direction).multiplyScalar(AXIS_LENGTH + 0.36)
      if (label) {
        label.visible = false
        this.graphAxisLabels.push(label)
      }
      const volumeLabel = this.createTextSprite(axis.volumeLabel, axis.cssColour, this.graphGroup)
      volumeLabel?.position.copy(axis.direction).multiplyScalar(AXIS_LENGTH + 0.36)
      if (volumeLabel) {
        volumeLabel.visible = false
        this.volumeAxisLabels.push(volumeLabel)
      }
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
    this.graphGroup.add(ticks)
  }

  private createOrigin() {
    const geometry = new THREE.SphereGeometry(0.075, 20, 20)
    const material = new THREE.MeshBasicMaterial({ color: 0xf7f4ee })
    const marker = new THREE.Mesh(geometry, material)
    marker.renderOrder = 5
    this.graphGroup.add(marker)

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
    this.graphGroup.add(ring)
  }

  private getTransform(): SamplerTransform {
    if (this.sampler?.field === 'volume') {
      return {
        position: [
          this.samplerTransformGroup.position.x / VOLUME_SHAPE_SCALE,
          this.samplerTransformGroup.position.y / VOLUME_SHAPE_SCALE,
          this.samplerTransformGroup.position.z / VOLUME_SHAPE_SCALE,
        ],
        rotation: [
          THREE.MathUtils.radToDeg(this.samplerTransformGroup.rotation.x),
          THREE.MathUtils.radToDeg(this.samplerTransformGroup.rotation.y),
          THREE.MathUtils.radToDeg(this.samplerTransformGroup.rotation.z),
        ],
        scale: this.samplerTransformGroup.scale.x / VOLUME_SHAPE_SCALE,
      }
    }
    return {
      position: [
        this.samplerTransformGroup.position.x,
        this.samplerTransformGroup.position.y,
        this.samplerTransformGroup.position.z,
      ],
      rotation: [
        THREE.MathUtils.radToDeg(this.samplerTransformGroup.rotation.x),
        THREE.MathUtils.radToDeg(this.samplerTransformGroup.rotation.y),
        THREE.MathUtils.radToDeg(this.samplerTransformGroup.rotation.z),
      ],
      scale: this.samplerTransformGroup.scale.x,
    }
  }

  private applyTransform(transform: SamplerTransform) {
    if (this.sampler?.field === 'volume') {
      this.volumeFrame.scale.set(VOLUME_HALF_WIDTH, VOLUME_HALF_HEIGHT, VOLUME_HALF_DEPTH)
      this.samplerTransformGroup.position.set(
        transform.position[0] * VOLUME_SHAPE_SCALE,
        transform.position[1] * VOLUME_SHAPE_SCALE,
        transform.position[2] * VOLUME_SHAPE_SCALE,
      )
      this.samplerTransformGroup.rotation.set(
        THREE.MathUtils.degToRad(transform.rotation[0]),
        THREE.MathUtils.degToRad(transform.rotation[1]),
        THREE.MathUtils.degToRad(transform.rotation[2]),
      )
      this.samplerTransformGroup.scale.setScalar(transform.scale * VOLUME_SHAPE_SCALE)
      return
    }
    this.volumeFrame.scale.set(1, 1, 1)
    this.samplerTransformGroup.position.fromArray(transform.position)
    this.samplerTransformGroup.rotation.set(
      THREE.MathUtils.degToRad(transform.rotation[0]),
      THREE.MathUtils.degToRad(transform.rotation[1]),
      THREE.MathUtils.degToRad(transform.rotation[2]),
    )
    this.samplerTransformGroup.scale.setScalar(transform.scale)
  }

  private readonly onTransformDragging = (event: { value: unknown }) => {
    const dragging = Boolean(event.value)
    this.transformDragging = dragging
    this.controls.enabled = !dragging
    if (dragging) {
      this.clearMarkerHover()
      this.emit({ type: 'transform-start' })
    } else {
      const raw = this.getTransform()
      const transform =
        this.sampler?.field === 'volume'
          ? constrainSamplerToVolume({ ...this.sampler, transform: raw })
          : raw
      this.applyTransform(transform)
      this.emit({ type: 'transform-end', transform })
    }
    this.requestRender()
  }

  private readonly onTransformObjectChange = () => {
    if (!this.sampler) return
    const raw = this.getTransform()
    const transform =
      this.sampler.field === 'volume'
        ? constrainSamplerToVolume({ ...this.sampler, transform: raw })
        : raw
    this.applyTransform(transform)
    this.sampler = { ...this.sampler, transform }
    this.emit({ type: 'transform-change', transform })
    this.requestRender()
  }

  private readonly onOrbitStart = () => {
    this.orbiting = true
    // The user takes over the camera from wherever the transition has brought it.
    this.cameraTweenStart = 0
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

  private updatePointer(event: PointerEvent) {
    const bounds = this.renderer.domElement.getBoundingClientRect()
    this.pointer.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1
    this.pointer.y = -((event.clientY - bounds.top) / bounds.height) * 2 + 1
    this.raycaster.setFromCamera(this.pointer, this.camera)
  }

  private intersectSampler() {
    this.raycaster.params.Line.threshold = 0.12
    const targets: THREE.Object3D[] = [this.curveLine, this.markers]
    if (this.shapeMesh.visible && this.shapeMesh.geometry.attributes.position) {
      targets.push(this.shapeMesh)
    }
    return this.raycaster.intersectObjects(targets, false)[0]
  }

  private readonly onPointerDown = (event: PointerEvent) => {
    // A gesture starts from where the sampler will end up, not from mid-transition.
    // This capture-phase listener runs before the transform gizmo records its start pose.
    this.finishSamplerTween()
    if (
      event.button !== 0 ||
      this.sampler?.field !== 'volume' ||
      this.transformDragging ||
      this.contextLost ||
      this.transformControls.axis
    ) {
      return
    }
    this.updatePointer(event)
    if (!this.intersectSampler()) return
    this.camera.getWorldDirection(this.dragNormal)
    this.samplerTransformGroup.getWorldPosition(this.dragCenter)
    this.dragPlane.setFromNormalAndCoplanarPoint(this.dragNormal, this.dragCenter)
    if (!this.raycaster.ray.intersectPlane(this.dragPlane, this.dragPoint)) return

    event.preventDefault()
    event.stopImmediatePropagation()
    this.volumeDrag = {
      pointerId: event.pointerId,
      startPoint: this.dragPoint.clone(),
      startClientY: event.clientY,
      startTransform: this.getTransform(),
      depthOnly: event.shiftKey,
    }
    this.container.dataset.dragging = 'true'
    this.container.dataset.dragMode = event.shiftKey ? 'depth' : 'screen'
    this.controls.enabled = false
    this.transformControls.enabled = false
    this.renderer.domElement.style.cursor = event.shiftKey ? 'ns-resize' : 'grabbing'
    this.renderer.domElement.setPointerCapture(event.pointerId)
    this.clearMarkerHover()
    this.emit({ type: 'transform-start' })
  }

  private readonly onPointerUp = (event: PointerEvent) => {
    if (!this.volumeDrag || event.pointerId !== this.volumeDrag.pointerId) return
    event.preventDefault()
    if (this.renderer.domElement.hasPointerCapture(this.volumeDrag.pointerId)) {
      this.renderer.domElement.releasePointerCapture(this.volumeDrag.pointerId)
    }
    this.volumeDrag = null
    this.container.dataset.dragging = 'false'
    delete this.container.dataset.dragMode
    this.controls.enabled = true
    this.transformControls.enabled = true
    this.renderer.domElement.style.cursor = 'move'
    this.emit({ type: 'transform-end', transform: this.getTransform() })
    this.requestRender()
  }

  private readonly onPointerMove = (event: PointerEvent) => {
    if (this.transformDragging || this.orbiting || this.contextLost) return
    this.updatePointer(event)

    if (this.volumeDrag && this.sampler) {
      if (event.pointerId !== this.volumeDrag.pointerId) return
      const dragSampler = { ...this.sampler, transform: this.volumeDrag.startTransform }
      let transform: SamplerTransform | null
      if (this.volumeDrag.depthOnly) {
        transform = translateSamplerOnVolume(
          dragSampler,
          0,
          0,
          (((event.clientY - this.volumeDrag.startClientY) / this.container.clientHeight) * 2) /
            VOLUME_SHAPE_SCALE,
        )
      } else {
        if (!this.raycaster.ray.intersectPlane(this.dragPlane, this.dragPoint)) return
        transform = translateSamplerOnVolume(
          dragSampler,
          (this.dragPoint.x - this.volumeDrag.startPoint.x) / VOLUME_DRAG_X,
          (this.dragPoint.y - this.volumeDrag.startPoint.y) / VOLUME_DRAG_Y,
          (this.dragPoint.z - this.volumeDrag.startPoint.z) / VOLUME_DRAG_Z,
        )
      }
      if (!transform) return
      this.applyTransform(transform)
      this.sampler = { ...this.sampler, transform }
      this.emit({ type: 'transform-change', transform })
      this.requestRender()
      return
    }

    const markerHit = this.raycaster.intersectObject(this.markers)[0]
    const index = markerHit?.instanceId
    if (typeof index === 'number') {
      if (index !== this.hoveredMarker) this.emitMarkerHover(index)
      return
    }
    this.clearMarkerHover()
    const overSampler =
      this.sampler?.field === 'volume' && !this.transformControls.axis && this.intersectSampler()
    // A gizmo handle under the pointer takes the press, so say so with the cursor.
    this.renderer.domElement.style.cursor = this.transformControls.axis
      ? 'pointer'
      : overSampler
        ? event.shiftKey
          ? 'ns-resize'
          : 'grab'
        : 'move'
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
      this.finishSamplerTween()
      this.finishCameraTween()
      this.particles.clear()
      this.pulseStart = 0
      this.curveLine.material.opacity = 0.92
      this.markers.material.opacity = 1
      this.correctionLines.material.opacity = 0.95
    }
  }

  /** Writes the sampler transition at eased progress `amount` (1 = settled). */
  private applySamplerFrame(amount: number) {
    if (this.tweenCurve) {
      const positions = this.curveLine.geometry.attributes.position as THREE.BufferAttribute
      lerpInto(positions.array as Float32Array, this.curveFrom, this.curveTo, amount)
      positions.needsUpdate = true
    }
    const count = this.markers.count
    lerpInto(this.markerNow, this.markerFrom, this.markerTo, amount, count * 3)
    lerpInto(this.colourNow, this.colourFrom, this.colourTo, amount, count * 3)
    for (let index = 0; index < count; index += 1) {
      const offset = index * 3
      const x = this.markerNow[offset]
      const y = this.markerNow[offset + 1]
      const z = this.markerNow[offset + 2]
      const scale = this.markerScaleFrom[index] + (1 - this.markerScaleFrom[index]) * amount
      this.markerScaleNow[index] = scale
      this.instanceMatrix.makeScale(scale, scale, scale).setPosition(x, y, z)
      this.markers.setMatrixAt(index, this.instanceMatrix)
      this.markerColor.setRGB(
        this.colourNow[offset],
        this.colourNow[offset + 1],
        this.colourNow[offset + 2],
      )
      this.markers.setColorAt(index, this.markerColor)
      this.markerLabels[index]?.position.set(x, y + 0.14, z)
    }
    this.markers.instanceMatrix.needsUpdate = true
    if (this.markers.instanceColor) this.markers.instanceColor.needsUpdate = true
    if (this.tweenTransform) {
      this.samplerTransformGroup.position.lerpVectors(
        this.groupFromPosition,
        this.groupToPosition,
        amount,
      )
      this.samplerTransformGroup.quaternion.slerpQuaternions(
        this.groupFromQuaternion,
        this.groupToQuaternion,
        amount,
      )
      this.samplerTransformGroup.scale.setScalar(
        this.groupFromScale + (this.groupToScale - this.groupFromScale) * amount,
      )
      this.volumeFrame.scale.lerpVectors(this.frameFromScale, this.frameToScale, amount)
    }
    this.shapeMesh.material.opacity = this.tweenShapeFill
      ? SHAPE_FILL_OPACITY * amount
      : SHAPE_FILL_OPACITY
  }

  /** Sheds particles from every marker in the marker's target colour. */
  private emitMarkerParticles(now: number, perMarker: number, speed: number) {
    if (!this.particles.active) this.particleTime = now
    for (let index = 0; index < this.markers.count; index += 1) {
      const offset = index * 3
      this.particles.emit(
        this.markerTo[offset],
        this.markerTo[offset + 1],
        this.markerTo[offset + 2],
        this.colourTo[offset],
        this.colourTo[offset + 1],
        this.colourTo[offset + 2],
        perMarker,
        speed,
      )
    }
  }

  private settleSamplerTween() {
    this.tweenStart = 0
    this.tweenShapeFill = false
    // Marker picking tests against a cached sphere; refresh it once markers rest.
    this.markers.computeBoundingSphere()
  }

  private finishSamplerTween() {
    if (this.tweenStart === 0) return
    this.applySamplerFrame(1)
    this.settleSamplerTween()
    this.requestRender()
  }

  private stepSamplerTween(now: number) {
    const progress = tweenProgress(now, this.tweenStart, TWEEN_MS)
    this.applySamplerFrame(easeInOutCubic(progress))
    if (progress < 1) return true
    this.settleSamplerTween()
    return false
  }

  private applyCameraFrame(amount: number) {
    this.controls.target.lerpVectors(this.cameraFromTarget, this.cameraToTarget, amount)
    // Swing the view direction along an arc so the camera keeps its distance.
    this.cameraStep.identity().slerp(this.cameraArc, amount)
    this.cameraDirection.copy(this.cameraFromDirection).applyQuaternion(this.cameraStep)
    const distance =
      this.cameraFromDistance + (this.cameraToDistance - this.cameraFromDistance) * amount
    this.camera.position.copy(this.controls.target).addScaledVector(this.cameraDirection, distance)
    this.camera.lookAt(this.controls.target)
  }

  private finishCameraTween() {
    if (this.cameraTweenStart === 0) return
    this.cameraTweenStart = 0
    this.applyCameraFrame(1)
    this.controls.update()
    this.requestRender()
  }

  private stepCameraTween(now: number) {
    const progress = tweenProgress(now, this.cameraTweenStart, TWEEN_MS)
    this.applyCameraFrame(easeInOutCubic(progress))
    if (progress < 1) return true
    this.cameraTweenStart = 0
    return false
  }

  /** Moves the camera to `position` looking at `target`, animated unless motion is reduced. */
  private moveCamera(position: Vec3, target: Vec3) {
    this.cameraFromTarget.copy(this.controls.target)
    this.cameraToTarget.fromArray(target)
    this.cameraFromDirection.copy(this.camera.position).sub(this.cameraFromTarget)
    this.cameraToDirection.fromArray(position).sub(this.cameraToTarget)
    this.cameraFromDistance = this.cameraFromDirection.length()
    this.cameraToDistance = this.cameraToDirection.length()
    const animate =
      !this.reducedMotion &&
      !this.hidden &&
      this.sampler !== null &&
      this.cameraFromDistance > 0.001 &&
      this.cameraToDistance > 0.001
    if (!animate) {
      this.cameraTweenStart = 0
      this.controls.target.fromArray(target)
      this.camera.position.fromArray(position)
      this.camera.lookAt(this.controls.target)
      this.controls.update()
      this.requestRender()
      return
    }
    this.cameraFromDirection.divideScalar(this.cameraFromDistance)
    this.cameraToDirection.divideScalar(this.cameraToDistance)
    this.cameraArc.setFromUnitVectors(this.cameraFromDirection, this.cameraToDirection)
    this.cameraTweenStart = performance.now()
    this.requestRender()
  }

  private readonly renderFrame = () => {
    if (this.disposed || this.contextLost || this.hidden) return false
    const now = performance.now()
    let tweening = false
    if (this.cameraTweenStart > 0) tweening = this.stepCameraTween(now)
    if (this.tweenStart > 0) tweening = this.stepSamplerTween(now) || tweening
    if (this.particles.active) {
      const delta = Math.min(0.05, (now - this.particleTime) / 1000)
      this.particleTime = now
      tweening = this.particles.step(delta) || tweening
    }
    const controlsChanged = this.controls.update()
    let pulsing = false
    if (this.pulseStart > 0) {
      const progress = (now - this.pulseStart) / 420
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
    return controlsChanged || pulsing || tweening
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
    this.volumeDrag = null
    this.container.dataset.dragging = 'false'
    delete this.container.dataset.dragMode
    this.controls.enabled = true
    this.transformControls.enabled = true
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
    ranges: VolumeRanges,
    gamutSlices: GamutSlicePlane[],
    correctionVectors: CorrectionVector[],
  ) {
    if (this.disposed) return
    const now = performance.now()
    const dragging = this.transformDragging || this.volumeDrag !== null
    // Discrete changes (presets, undo, typed values, suggestions) ease into place;
    // the first state, drags and other rapid streams apply at once.
    const animate =
      this.sampler !== null &&
      !this.reducedMotion &&
      !this.hidden &&
      !this.contextLost &&
      !dragging &&
      now - this.lastSamplerUpdate > STREAM_GAP_MS
    this.lastSamplerUpdate = now
    const fieldChanged = this.sampler?.field !== sampler.field
    const initial = this.sampler === null
    this.sampler = sampler
    const volumeMode = sampler.field === 'volume'
    this.container.dataset.field = sampler.field
    this.container.dataset.volumeVisible = String(volumeMode)
    this.volumeField.update(ranges, sampler.gamutPolicy)
    this.volumeField.setVisible(volumeMode)
    this.graphGroup.visible = true
    this.graphAxisLabels.forEach((label) => {
      label.visible = !volumeMode
    })
    this.volumeAxisLabels.forEach((label) => {
      label.visible = volumeMode
    })
    this.gamutGroup.visible = !volumeMode
    this.correctionLines.visible = !volumeMode
    this.selectionHelper.visible = !volumeMode && Boolean(this.selection)
    this.renderer.domElement.setAttribute(
      'aria-label',
      volumeMode
        ? '3D volumetric colour workspace with hue, lightness, and chroma axes'
        : '3D parametric colour workspace with labelled axes',
    )
    if (fieldChanged && !initial) this.setCameraPreset('iso')

    const curvePoints = getSamplerCurvePoints(sampler, CURVE_SEGMENTS)
    const positions = this.curveLine.geometry.attributes.position as THREE.BufferAttribute
    const curveArray = positions.array as Float32Array
    curvePoints.forEach((point, index) => {
      const offset = index * 3
      this.curveTo[offset] = point[0]
      this.curveTo[offset + 1] = point[1]
      this.curveTo[offset + 2] = point[2]
    })
    const sameTopology = curvePoints.length > 0 && curvePoints.length === this.curveCount
    const curveChanged =
      !sameTopology || buffersDiffer(curveArray, this.curveTo, curvePoints.length * 3)
    // The curve morphs point for point; it cannot morph to or from an empty curve.
    this.tweenCurve = animate && sameTopology && curveChanged
    if (this.tweenCurve) {
      this.curveFrom.set(curveArray)
    } else {
      curveArray.set(this.curveTo)
      positions.needsUpdate = true
    }
    this.curveCount = curvePoints.length
    this.curveLine.geometry.setDrawRange(0, curvePoints.length)

    const geometrySignature = JSON.stringify([
      sampler.field,
      sampler.kind,
      sampler.params,
      sampler.formula,
    ])
    if (geometrySignature !== this.samplerGeometrySignature) {
      this.samplerGeometrySignature = geometrySignature
      this.shapeMesh.geometry.dispose()
      if (volumeMode && isSamplerClosed(sampler) && curvePoints.length > 2) {
        const shape = new THREE.Shape()
        shape.moveTo(curvePoints[0][0], curvePoints[0][1])
        for (const point of curvePoints.slice(1)) shape.lineTo(point[0], point[1])
        shape.closePath()
        this.shapeMesh.geometry = new THREE.ShapeGeometry(shape)
        this.shapeMesh.visible = true
      } else {
        this.shapeMesh.geometry = new THREE.BufferGeometry()
        this.shapeMesh.visible = false
      }
      // The fill cannot morph, so it fades in with the new outline.
      this.tweenShapeFill = animate
    }
    this.shapeMesh.visible = volumeMode && isSamplerClosed(sampler) && curvePoints.length > 2

    const localSampler: SamplerState = {
      ...sampler,
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: 1 },
    }
    const samplePoints = getSamplerSamplePoints(localSampler)
    const previousCount = this.markers.count
    const markerLength = samplePoints.length * 3
    samplePoints.forEach((point, index) => {
      const offset = index * 3
      this.markerTo[offset] = point[0]
      this.markerTo[offset + 1] = point[1]
      this.markerTo[offset + 2] = point[2]
      const color = colors[index]
      if (color) {
        this.markerColor.set(color.hex)
        this.colourTo[offset] = this.markerColor.r
        this.colourTo[offset + 1] = this.markerColor.g
        this.colourTo[offset + 2] = this.markerColor.b
      }
    })
    const markersChanged =
      samplePoints.length !== previousCount ||
      buffersDiffer(this.markerNow, this.markerTo, markerLength) ||
      buffersDiffer(this.colourNow, this.colourTo, markerLength, 1e-3)
    for (let index = 0; index < samplePoints.length; index += 1) {
      const offset = index * 3
      // Markers that already exist glide and recolour; new ones grow in place.
      const existing = animate && index < previousCount
      for (let channel = 0; channel < 3; channel += 1) {
        this.markerFrom[offset + channel] = existing
          ? this.markerNow[offset + channel]
          : this.markerTo[offset + channel]
        this.colourFrom[offset + channel] = existing
          ? this.colourNow[offset + channel]
          : this.colourTo[offset + channel]
      }
      this.markerScaleFrom[index] = existing ? this.markerScaleNow[index] : animate ? 0 : 1
    }
    this.markers.count = samplePoints.length
    this.markerLabels.forEach((label, index) => {
      label.visible = index < samplePoints.length
    })

    if (!volumeMode && gamutSlices !== this.gamutSlices) this.updateGamutSlices(gamutSlices)
    if (volumeMode) {
      this.correctionLines.geometry.setDrawRange(0, 0)
      this.correctionVectorCount = 0
    } else {
      this.updateCorrectionVectors(correctionVectors)
    }

    let poseChanged = false
    this.tweenTransform = !dragging
    if (this.tweenTransform) {
      // Read the target pose from the group, then put the current pose back to blend from it.
      this.groupFromPosition.copy(this.samplerTransformGroup.position)
      this.groupFromQuaternion.copy(this.samplerTransformGroup.quaternion)
      this.groupFromScale = this.samplerTransformGroup.scale.x
      this.frameFromScale.copy(this.volumeFrame.scale)
      this.applyTransform(sampler.transform)
      this.groupToPosition.copy(this.samplerTransformGroup.position)
      this.groupToQuaternion.copy(this.samplerTransformGroup.quaternion)
      this.groupToScale = this.samplerTransformGroup.scale.x
      this.frameToScale.copy(this.volumeFrame.scale)
      poseChanged =
        this.groupFromPosition.distanceToSquared(this.groupToPosition) > 1e-8 ||
        Math.abs(this.groupFromQuaternion.dot(this.groupToQuaternion)) < 1 - 1e-7 ||
        Math.abs(this.groupFromScale - this.groupToScale) > 1e-5 ||
        this.frameFromScale.distanceToSquared(this.frameToScale) > 1e-8
    }

    const changed = curveChanged || markersChanged || poseChanged
    if (animate && (changed || this.tweenStart > 0 || this.tweenShapeFill)) {
      this.tweenStart = now
      this.applySamplerFrame(0)
      if (changed) this.emitMarkerParticles(now, BURST_PARTICLES, 0.55)
    } else {
      this.applySamplerFrame(1)
      this.settleSamplerTween()
      // Live gestures leave a light trail in the colours being chosen.
      const moving = changed || dragging
      if (moving && !initial && !this.reducedMotion && !this.hidden) {
        if (now - this.lastTrail >= TRAIL_INTERVAL_MS) {
          this.lastTrail = now
          this.emitMarkerParticles(now, 1, 0.22)
        }
      }
    }

    if (this.hoveredMarker !== null) {
      if (this.hoveredMarker < this.markers.count) this.emitMarkerHover(this.hoveredMarker)
      else this.clearMarkerHover()
    }
    this.startPulse()
    this.requestRender()
  }

  /** Switches the gizmo between moving the sampler and turning it about its axes. */
  setGizmoMode(mode: GizmoMode) {
    if (this.disposed) return
    this.transformControls.setMode(mode)
    this.requestRender()
  }

  setCameraPreset(preset: CameraPreset) {
    if (this.disposed || this.contextLost) return
    this.moveCamera(getCameraPreset(preset), [0, 0, 0])
    this.emit({ type: 'camera-change', preset })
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
      this.selectionHelper.visible = this.sampler?.field !== 'volume'
    } else {
      this.selectionHelper.visible = false
    }
    this.requestRender()
  }

  frameSelection(bounds?: FrameBounds) {
    if (this.disposed || this.contextLost) return
    const frameBounds =
      bounds ??
      (this.sampler?.field === 'volume'
        ? {
            min: [-VOLUME_HALF_WIDTH, -VOLUME_HALF_HEIGHT, -VOLUME_HALF_DEPTH] as Vec3,
            max: [VOLUME_HALF_WIDTH, VOLUME_HALF_HEIGHT, VOLUME_HALF_DEPTH] as Vec3,
          }
        : (this.selection ?? (this.sampler ? getSamplerBounds(this.sampler) : defaultFrameBounds)))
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
    this.moveCamera(
      getFrameCameraPosition(frameBounds, direction, this.camera.fov, this.camera.aspect),
      center,
    )
    this.emit({ type: 'camera-change', preset: null })
  }

  getDiagnostics(): SceneDiagnostics {
    return {
      renderCount: this.renderCount,
      pending: this.scheduler.pending,
      disposed: this.disposed,
      markerCount: this.markers.count,
      samplerKind: this.sampler?.kind ?? null,
      samplerField: this.sampler?.field ?? null,
      volumeVisible: this.volumeField.group.visible,
      directDragging: this.volumeDrag !== null,
      gamutSliceCount: this.gamutSliceCount,
      correctionVectorCount: this.correctionVectorCount,
      pixelRatio: this.renderer.getPixelRatio(),
      curveSegments: CURVE_SEGMENTS,
      hidden: this.hidden,
      pulsing: this.pulseStart > 0,
      tweening: this.tweenStart > 0 || this.cameraTweenStart > 0,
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
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown, true)
    this.renderer.domElement.removeEventListener('pointermove', this.onPointerMove, false)
    this.renderer.domElement.removeEventListener('pointerup', this.onPointerUp, true)
    this.renderer.domElement.removeEventListener('pointercancel', this.onPointerUp, true)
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
    this.particles.dispose()
    this.volumeField.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}
