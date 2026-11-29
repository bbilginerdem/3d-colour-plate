import * as THREE from 'three'
import type { GamutPolicy } from '../core/types'
import type { VolumeRanges } from '../core/volume'

const VOLUME_WIDTH = 4.4
const VOLUME_HEIGHT = 3.2
const VOLUME_DEPTH = 2.4
const SLICE_COUNT = 8
const SLICE_OPACITY = 0.16

const vertexShader = `
attribute float aChroma;
varying vec2 vUv;
varying float vChroma;

void main() {
  vUv = uv;
  vChroma = aChroma;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

// Documented GLSL exception: the palette remains authoritative in core/color.ts.
const fragmentShader = `
uniform float uHueMin;
uniform float uHueMax;
uniform float uLightnessMin;
uniform float uLightnessMax;
uniform float uChromaMin;
uniform float uChromaMax;
uniform float uClip;
uniform float uOpacity;
varying vec2 vUv;
varying float vChroma;

const float PI = 3.141592653589793;

vec3 oklchToLinearSrgb(float lightness, float chroma, float hue) {
  float a = chroma * cos(hue);
  float b = chroma * sin(hue);
  float l = lightness + 0.3963377774 * a + 0.2158037573 * b;
  float m = lightness - 0.1055613458 * a - 0.0638541728 * b;
  float s = lightness - 0.0894841775 * a - 1.2914855480 * b;
  float l3 = l * l * l;
  float m3 = m * m * m;
  float s3 = s * s * s;
  return vec3(
    4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
    -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
    -0.0041960863 * l3 - 0.7034186147 * m3 + 1.7076147010 * s3
  );
}

bool inSrgbGamut(vec3 rgb) {
  return all(greaterThanEqual(rgb, vec3(0.0))) && all(lessThanEqual(rgb, vec3(1.0)));
}

void main() {
  float hue = radians(mix(uHueMin, uHueMax, clamp(vUv.x, 0.0, 1.0)));
  float lightness = mix(uLightnessMin, uLightnessMax, clamp(vUv.y, 0.0, 1.0));
  float chroma = mix(uChromaMin, uChromaMax, vChroma);
  vec3 rgb = oklchToLinearSrgb(lightness, chroma, hue);

  if (!inSrgbGamut(rgb)) {
    if (uClip > 0.5) {
      rgb = clamp(rgb, 0.0, 1.0);
    } else {
      float low = 0.0;
      float high = chroma;
      for (int iteration = 0; iteration < 10; iteration++) {
        float middle = (low + high) * 0.5;
        vec3 candidate = oklchToLinearSrgb(lightness, middle, hue);
        if (inSrgbGamut(candidate)) low = middle;
        else high = middle;
      }
      rgb = oklchToLinearSrgb(lightness, low, hue);
    }
  }

  gl_FragColor = vec4(clamp(rgb, 0.0, 1.0), uOpacity);
  #include <colorspace_fragment>
}
`

export class ColourVolumeField {
  readonly group = new THREE.Group()
  private readonly geometry: THREE.BufferGeometry
  private readonly material: THREE.ShaderMaterial
  private readonly borderGeometry: THREE.EdgesGeometry
  private readonly borderMaterial: THREE.LineBasicMaterial

  constructor() {
    const positions: number[] = []
    const uvs: number[] = []
    const chromas: number[] = []
    const indices: number[] = []
    const halfWidth = VOLUME_WIDTH / 2
    const halfHeight = VOLUME_HEIGHT / 2
    const halfDepth = VOLUME_DEPTH / 2

    for (let index = 0; index < SLICE_COUNT; index += 1) {
      const z = -halfDepth + (index / (SLICE_COUNT - 1)) * VOLUME_DEPTH
      const chroma = index / (SLICE_COUNT - 1)
      const offset = positions.length / 3
      positions.push(
        -halfWidth,
        -halfHeight,
        z,
        halfWidth,
        -halfHeight,
        z,
        halfWidth,
        halfHeight,
        z,
        -halfWidth,
        halfHeight,
        z,
      )
      uvs.push(0, 0, 1, 0, 1, 1, 0, 1)
      chromas.push(chroma, chroma, chroma, chroma)
      indices.push(offset, offset + 1, offset + 2, offset, offset + 2, offset + 3)
    }

    this.geometry = new THREE.BufferGeometry()
    this.geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    this.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    this.geometry.setAttribute('aChroma', new THREE.Float32BufferAttribute(chromas, 1))
    this.geometry.setIndex(indices)
    this.geometry.computeBoundingSphere()

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uHueMin: { value: 0 },
        uHueMax: { value: 360 },
        uLightnessMin: { value: 0.32 },
        uLightnessMax: { value: 0.82 },
        uChromaMin: { value: 0 },
        uChromaMax: { value: 0.28 },
        uClip: { value: 0 },
        uOpacity: { value: SLICE_OPACITY },
      },
      vertexShader,
      fragmentShader,
      side: THREE.DoubleSide,
      toneMapped: false,
      transparent: true,
      depthWrite: false,
    })
    const slices = new THREE.Mesh(this.geometry, this.material)
    slices.renderOrder = 1
    this.group.add(slices)

    const boxGeometry = new THREE.BoxGeometry(VOLUME_WIDTH, VOLUME_HEIGHT, VOLUME_DEPTH)
    this.borderGeometry = new THREE.EdgesGeometry(boxGeometry)
    boxGeometry.dispose()
    this.borderMaterial = new THREE.LineBasicMaterial({
      color: '#f7f4ee',
      transparent: true,
      opacity: 0.32,
    })
    const border = new THREE.LineSegments(this.borderGeometry, this.borderMaterial)
    border.renderOrder = 3
    this.group.add(border)
    this.group.visible = false
  }

  update(ranges: VolumeRanges, policy: GamutPolicy) {
    this.material.uniforms.uHueMin.value = ranges.hue.min
    this.material.uniforms.uHueMax.value = ranges.hue.max
    this.material.uniforms.uLightnessMin.value = ranges.lightness.min
    this.material.uniforms.uLightnessMax.value = ranges.lightness.max
    this.material.uniforms.uChromaMin.value = ranges.chroma.min
    this.material.uniforms.uChromaMax.value = ranges.chroma.max
    this.material.uniforms.uClip.value = policy === 'clip' ? 1 : 0
  }

  setVisible(visible: boolean) {
    this.group.visible = visible
  }

  dispose() {
    this.geometry.dispose()
    this.material.dispose()
    this.borderGeometry.dispose()
    this.borderMaterial.dispose()
  }
}
