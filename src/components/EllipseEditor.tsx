import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { oklchToRgb } from '../color'
import { samplePlaneOklch } from '../plate'
import type { PlateState, Point3 } from '../types'

interface EllipseEditorProps {
  state: PlateState
  playing: boolean
  onPlayingChange: (playing: boolean) => void
  onHandlesChange: (handles: Point3[]) => void
}

interface SceneBundle {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  controls: OrbitControls
  handles: THREE.Mesh<THREE.SphereGeometry, THREE.MeshStandardMaterial>[]
  line: THREE.LineLoop<THREE.BufferGeometry, THREE.LineBasicMaterial>
  shapeMesh: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>
  planeMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
}

const PLANE_WIDTH = 4.4
const PLANE_HEIGHT = 3.2
const HALF_WIDTH = PLANE_WIDTH / 2
const HALF_HEIGHT = PLANE_HEIGHT / 2

export function EllipseEditor({
  state,
  playing,
  onPlayingChange,
  onHandlesChange,
}: EllipseEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const bundleRef = useRef<SceneBundle | null>(null)
  const stateRef = useRef(state)
  const playingRef = useRef(playing)
  const selectedRef = useRef(0)
  const callbackRef = useRef(onHandlesChange)
  const playingCallbackRef = useRef(onPlayingChange)
  const dragRef = useRef<{
    startWorld: THREE.Vector3
    handles: Point3[]
  } | null>(null)
  const [selected, setSelected] = useState(0)

  stateRef.current = state
  playingRef.current = playing
  callbackRef.current = onHandlesChange
  playingCallbackRef.current = onPlayingChange

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#0e0e11')

    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100)
    camera.position.set(0, 0.15, 5.5)

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.domElement.style.cursor = 'move'
    container.appendChild(renderer.domElement)

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.minDistance = 3.4
    controls.maxDistance = 8
    controls.target.set(0, 0, 0)

    const planeGeometry = new THREE.PlaneGeometry(PLANE_WIDTH, PLANE_HEIGHT, 80, 60)
    const planeVertexCount = planeGeometry.attributes.position.count
    planeGeometry.setAttribute(
      'color',
      new THREE.BufferAttribute(new Float32Array(planeVertexCount * 3), 3),
    )
    const planeMaterial = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
    })
    const planeMesh = new THREE.Mesh(planeGeometry, planeMaterial)
    scene.add(planeMesh)

    const borderGeometry = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-HALF_WIDTH, -HALF_HEIGHT, 0.012),
      new THREE.Vector3(HALF_WIDTH, -HALF_HEIGHT, 0.012),
      new THREE.Vector3(HALF_WIDTH, HALF_HEIGHT, 0.012),
      new THREE.Vector3(-HALF_WIDTH, HALF_HEIGHT, 0.012),
    ])
    const borderMaterial = new THREE.LineBasicMaterial({
      color: '#f7f4ee',
      transparent: true,
      opacity: 0.55,
    })
    const border = new THREE.LineLoop(borderGeometry, borderMaterial)
    scene.add(border)

    const shapeGeometry = new THREE.CircleGeometry(1, 72)
    const shapeMaterial = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    const shapeMesh = new THREE.Mesh(shapeGeometry, shapeMaterial)
    shapeMesh.renderOrder = 1
    scene.add(shapeMesh)

    const linePoints = Array.from({ length: 129 }, () => new THREE.Vector3())
    const lineGeometry = new THREE.BufferGeometry().setFromPoints(linePoints)
    const lineMaterial = new THREE.LineBasicMaterial({
      color: '#f7f4ee',
      transparent: true,
      opacity: 0.9,
      depthTest: false,
    })
    const line = new THREE.LineLoop(lineGeometry, lineMaterial)
    line.renderOrder = 3
    scene.add(line)

    const handleGeometry = new THREE.SphereGeometry(0.065, 20, 20)
    const handles = Array.from({ length: 4 }, (_, index) => {
      const material = new THREE.MeshStandardMaterial({
        color: '#f7f4ee',
        roughness: 0.28,
        metalness: 0.08,
        emissive: '#000000',
      })
      const handle = new THREE.Mesh(handleGeometry, material)
      handle.userData.index = index
      handle.renderOrder = 4
      scene.add(handle)
      return handle
    })

    const bundle: SceneBundle = {
      renderer,
      scene,
      camera,
      controls,
      handles,
      line,
      shapeMesh,
      planeMesh,
    }
    bundleRef.current = bundle

    const updatePlaneColors = (plate: PlateState) => {
      const positions = planeGeometry.attributes.position as THREE.BufferAttribute
      const colors = planeGeometry.attributes.color as THREE.BufferAttribute
      for (let index = 0; index < planeVertexCount; index += 1) {
        const normalizedX = positions.getX(index) / HALF_WIDTH
        const normalizedY = positions.getY(index) / HALF_HEIGHT
        colors.setXYZ(
          index,
          ...oklchToRgb(...samplePlaneOklch(plate, normalizedX, normalizedY)),
        )
      }
      colors.needsUpdate = true
    }

    const applyState = (plate: PlateState, time: number) => {
      const offsetX = playingRef.current ? Math.sin(time * 0.72) * 0.16 : 0
      const offsetY = playingRef.current ? Math.sin(time * 0.93) * 0.1 : 0
      const animatedHandles = plate.handles3d.map((handle) => ({
        ...handle,
        x: handle.x + offsetX,
        y: handle.y + offsetY,
      }))
      const worldHandles = animatedHandles.map(
        (handle) =>
          new THREE.Vector3(
            handle.x * HALF_WIDTH,
            handle.y * HALF_HEIGHT,
            0.075,
          ),
      )

      const minX = Math.min(...worldHandles.map((point) => point.x))
      const maxX = Math.max(...worldHandles.map((point) => point.x))
      const minY = Math.min(...worldHandles.map((point) => point.y))
      const maxY = Math.max(...worldHandles.map((point) => point.y))
      const centerX = (minX + maxX) / 2
      const centerY = (minY + maxY) / 2
      const radiusX = Math.max(0.08, (maxX - minX) / 2)
      const radiusY = Math.max(0.08, (maxY - minY) / 2)

      shapeMesh.position.set(centerX, centerY, 0.025)
      shapeMesh.scale.set(radiusX, radiusY, 1)

      const positions = lineGeometry.attributes.position as THREE.BufferAttribute
      for (let index = 0; index < 129; index += 1) {
        const angle = (index / 128) * Math.PI * 2
        positions.setXYZ(
          index,
          centerX + Math.cos(angle) * radiusX,
          centerY + Math.sin(angle) * radiusY,
          0.055,
        )
      }
      positions.needsUpdate = true
      lineGeometry.computeBoundingSphere()

      handles.forEach((handle, index) => {
        handle.position.copy(worldHandles[index])
        handle.material.emissive.set(
          selectedRef.current === index ? '#6f6f78' : '#000000',
        )
        handle.scale.setScalar(selectedRef.current === index ? 1.18 : 1)
      })
    }

    const raycaster = new THREE.Raycaster()
    const pointer = new THREE.Vector2()
    const dragPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0)
    const planePoint = new THREE.Vector3()
    const updatePointer = (event: PointerEvent) => {
      const bounds = renderer.domElement.getBoundingClientRect()
      pointer.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1
      pointer.y = -((event.clientY - bounds.top) / bounds.height) * 2 + 1
      raycaster.setFromCamera(pointer, camera)
    }
    const intersectPlane = () =>
      raycaster.ray.intersectPlane(dragPlane, planePoint)

    const onPointerDown = (event: PointerEvent) => {
      updatePointer(event)
      const hit = raycaster.intersectObjects([shapeMesh, ...handles])[0]
      if (!hit) return
      const startWorld = intersectPlane()
      if (!startWorld) return
      event.preventDefault()
      event.stopPropagation()
      if (hit.object !== shapeMesh) {
        const index = hit.object.userData.index as number
        selectedRef.current = index
        setSelected(index)
      }
      dragRef.current = {
        startWorld: startWorld.clone(),
        handles: stateRef.current.handles3d.map((handle) => ({ ...handle })),
      }
      controls.enabled = false
      playingCallbackRef.current(false)
      renderer.domElement.style.cursor = 'grabbing'
      renderer.domElement.setPointerCapture(event.pointerId)
    }

    const onPointerMove = (event: PointerEvent) => {
      const drag = dragRef.current
      if (!drag) {
        updatePointer(event)
        const hit = raycaster.intersectObjects([shapeMesh, ...handles])[0]
        renderer.domElement.style.cursor = hit ? 'grab' : 'move'
        return
      }

      event.preventDefault()
      event.stopPropagation()
      updatePointer(event)
      const currentWorld = intersectPlane()
      if (!currentWorld) return
      const deltaX = (currentWorld.x - drag.startWorld.x) / HALF_WIDTH
      const deltaY = (currentWorld.y - drag.startWorld.y) / HALF_HEIGHT
      const next = drag.handles.map((handle) => ({
        ...handle,
        x: handle.x + deltaX,
        y: handle.y + deltaY,
      }))

      const minX = Math.min(...next.map((handle) => handle.x))
      const maxX = Math.max(...next.map((handle) => handle.x))
      const minY = Math.min(...next.map((handle) => handle.y))
      const maxY = Math.max(...next.map((handle) => handle.y))
      let shiftX = 0
      let shiftY = 0
      if (minX < -0.98) shiftX = -0.98 - minX
      else if (maxX > 0.98) shiftX = 0.98 - maxX
      if (minY < -0.98) shiftY = -0.98 - minY
      else if (maxY > 0.98) shiftY = 0.98 - maxY
      next.forEach((handle) => {
        handle.x += shiftX
        handle.y += shiftY
      })
      callbackRef.current(next)
    }

    const endDrag = (event: PointerEvent) => {
      if (!dragRef.current) return
      event.preventDefault()
      event.stopPropagation()
      dragRef.current = null
      controls.enabled = true
      renderer.domElement.style.cursor = 'move'
      if (renderer.domElement.hasPointerCapture(event.pointerId)) {
        renderer.domElement.releasePointerCapture(event.pointerId)
      }
    }

    renderer.domElement.addEventListener('pointerdown', onPointerDown, true)
    renderer.domElement.addEventListener('pointermove', onPointerMove, true)
    renderer.domElement.addEventListener('pointerup', endDrag, true)
    renderer.domElement.addEventListener('pointercancel', endDrag, true)

    const resize = () => {
      const width = container.clientWidth
      const height = container.clientHeight
      if (!width || !height) return
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
    }
    const resizeObserver = new ResizeObserver(resize)
    resizeObserver.observe(container)
    resize()

    let planeSignature = ''
    let frame = 0
    const start = performance.now()
    const render = (now: number) => {
      frame = requestAnimationFrame(render)
      const plate = stateRef.current
      const signature = JSON.stringify([
        plate.hue,
        plate.chroma,
        plate.lightness,
      ])
      if (signature !== planeSignature) {
        planeSignature = signature
        updatePlaneColors(plate)
      }
      if (!dragRef.current) {
        applyState(plate, (now - start) / 1000)
      }
      controls.update()
      renderer.render(scene, camera)
    }
    frame = requestAnimationFrame(render)

    return () => {
      cancelAnimationFrame(frame)
      resizeObserver.disconnect()
      renderer.domElement.removeEventListener('pointerdown', onPointerDown, true)
      renderer.domElement.removeEventListener('pointermove', onPointerMove, true)
      renderer.domElement.removeEventListener('pointerup', endDrag, true)
      renderer.domElement.removeEventListener('pointercancel', endDrag, true)
      controls.dispose()
      handleGeometry.dispose()
      handles.forEach((handle) => handle.material.dispose())
      planeGeometry.dispose()
      planeMaterial.dispose()
      borderGeometry.dispose()
      borderMaterial.dispose()
      shapeGeometry.dispose()
      shapeMaterial.dispose()
      lineGeometry.dispose()
      lineMaterial.dispose()
      renderer.dispose()
      renderer.domElement.remove()
      bundleRef.current = null
    }
  }, [])

  useEffect(() => {
    selectedRef.current = selected
  }, [selected])

  return (
    <div className="ellipse-editor" ref={containerRef}>
      <div className="plane-axis axis-hue">Hue →</div>
      <div className="plane-axis axis-lightness">Lightness →</div>
      <div className="editor-hint ellipse-hint">
        Drag the ellipse across the colour plane. Empty space orbits.
      </div>
    </div>
  )
}
