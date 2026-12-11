<script setup lang="ts">
// Renders a Scene with three.js and plays one step at a time.
// The parent drives `step`; tapping a part emits `part` with its name.
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { Scene, SceneOp, ScenePart } from '~/utils/scene'

const props = defineProps<{ scene: Scene; step: number }>()
const emit = defineEmits<{ part: [name: string] }>()

const host = ref<HTMLDivElement>()
const ink = ref<SVGSVGElement>()

type Tick = (t: number, dt: number) => void
let renderer: THREE.WebGLRenderer, labels: CSS2DRenderer
let world: THREE.Scene, camera: THREE.PerspectiveCamera, controls: OrbitControls
let parts = new Map<string, THREE.Object3D>()
let ticks: Tick[] = []
let fit = { center: new THREE.Vector3(), dist: 10 }
let focus: THREE.Object3D | null = null
let circle: SVGPathElement | null = null
let playedUpTo = -1
const clock = new THREE.Clock()
const CREAM = new THREE.Color('#ffffff')

function makePart(p: ScenePart): THREE.Object3D {
  const [w = 1, h = 1, d = 1] = p.size
  let obj: THREE.Object3D
  if (p.shape === 'label') {
    const el = document.createElement('div')
    el.className = 'hx-label'
    el.textContent = p.name
    obj = new CSS2DObject(el)
  } else if (p.shape === 'anchor') {
    obj = new THREE.Object3D()
  } else {
    const geo = {
      box: () => new RoundedBoxGeometry(Math.abs(w) || 1, Math.abs(h) || 1, Math.abs(d) || 1, 4, Math.min(Math.abs(w), Math.abs(h), Math.abs(d)) * 0.18),
      sphere: () => new THREE.SphereGeometry(w, 48, 32),
      cylinder: () => new THREE.CylinderGeometry(w / 2, w / 2, h, 48),
      cone: () => new THREE.ConeGeometry(w / 2, h, 48),
      torus: () => new THREE.TorusGeometry(w, Math.min(0.12, Math.max(0.04, h * 0.06)), 20, 96),
      ring: () => new THREE.TorusGeometry(w, 0.025, 8, 128),
    }[p.shape]()
    const color = new THREE.Color(p.color).lerp(CREAM, 0.04)
    obj = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ color, roughness: 0.55, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.35, sheen: 0.4, sheenColor: new THREE.Color('#ffffff') }))
  }
  obj.position.fromArray(p.pos)
  obj.userData = { part: p, base: obj.position.clone() }
  if (p.shape !== 'label') unfold(obj)
  obj.visible = p.visible
  return obj
}

let dotTexture: THREE.Texture | null = null
function softDot() {
  if (dotTexture) return dotTexture
  const c = document.createElement('canvas'); c.width = c.height = 64
  const g = c.getContext('2d')!, r = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.45, 'rgba(255,255,255,0.85)'); r.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = r; g.fillRect(0, 0, 64, 64)
  dotTexture = new THREE.CanvasTexture(c)
  return dotTexture
}

function addFlow(from: THREE.Object3D, to: THREE.Object3D, color: string) {
  const n = 26
  const pos = new Float32Array(n * 3)
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color, size: 0.22, map: softDot(), transparent: true, opacity: 0.85, depthWrite: false, alphaTest: 0.01 }))
  world.add(pts)
  const phase = Array.from({ length: n }, (_, i) => i / n)
  const jitter = Array.from({ length: n * 3 }, () => (Math.random() - 0.5) * 0.12)
  const a = new THREE.Vector3(), b = new THREE.Vector3()
  ticks.push((t) => {
    from.getWorldPosition(a); to.getWorldPosition(b)
    for (let i = 0; i < n; i++) {
      const k = (phase[i]! + t * 0.28) % 1
      pos[i * 3] = a.x + (b.x - a.x) * k + jitter[i * 3]!
      pos[i * 3 + 1] = a.y + (b.y - a.y) * k + jitter[i * 3 + 1]! + Math.sin(k * Math.PI) * 0.4
      pos[i * 3 + 2] = a.z + (b.z - a.z) * k + jitter[i * 3 + 2]!
    }
    geo.attributes.position!.needsUpdate = true
  })
}

function runOp(op: SceneOp) {
  // model-chosen camera moves often lose the model; the auto-framed orbit always looks right
  if (op.op === 'camera') return
  const o = parts.get(op.target)
  if (!o) return
  const mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined
  switch (op.op) {
    case 'show':
      o.visible = true
      o.scale.setScalar(0.01)
      ticks.push(() => o.scale.lerp(new THREE.Vector3(1, 1, 1), 0.12))
      break
    case 'hide': o.visible = false; break
    case 'move': {
      if (!op.to) break
      const goal = new THREE.Vector3(...op.to)
      ticks.push(() => { o.position.lerp(goal, 0.05); o.userData.base.copy(o.position) })
      break
    }
    case 'spin': {
      const [x, y, z] = op.to ?? [0, 1, 0]
      ticks.push((_t, dt) => { o.rotation.x += x * dt; o.rotation.y += y * dt; o.rotation.z += z * dt })
      break
    }
    case 'oscillate': {
      const [x, y, z] = op.to ?? [0, 0.5, 0]
      ticks.push((t) => {
        const k = Math.sin(t * 4), b = o.userData.base as THREE.Vector3
        o.position.set(b.x + x * k, b.y + y * k, b.z + z * k)
      })
      break
    }
    case 'pulse':
      if (mat) {
        mat.emissive = new THREE.Color(o.userData.part.color)
        ticks.push((t) => { mat.emissiveIntensity = 0.35 + 0.45 * Math.sin(t * 5) })
      }
      break
    case 'color': if (mat && op.target2) mat.color.set(op.target2); break
    case 'flow': {
      const to = op.target2 ? parts.get(op.target2) : undefined
      if (to) addFlow(o, to, '#5b5bf6')
      break
    }
  }
}

// Parts fly out of the orb's spot (scene center) and grow into place.
let unfoldFrom = new THREE.Vector3()
let unfoldIndex = 0
function unfold(o: THREE.Object3D) {
  const goal = o.position.clone(), delay = unfoldIndex++ * 0.07
  let started = -1
  o.position.copy(unfoldFrom)
  o.scale.setScalar(0.001)
  const tick: Tick = (t) => {
    if (started < 0) started = t
    const k = Math.min(1, Math.max(0, (t - started - delay) / 0.9))
    const e = 1 - Math.pow(1 - k, 3)
    o.position.lerpVectors(unfoldFrom, goal, e)
    o.scale.setScalar(Math.max(0.001, e))
    if (k >= 1) { o.position.copy(goal); ticks.splice(ticks.indexOf(tick), 1) }
  }
  ticks.push(tick)
}

// --- hand-drawn circle around the focused part (SVG over the canvas) ---
function screenBox(o: THREE.Object3D) {
  const W = host.value!.clientWidth, H = host.value!.clientHeight
  const toScreen = (v: THREE.Vector3) => { v.project(camera); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H] as const }
  if (!(o as THREE.Mesh).isMesh) {
    const [x, y] = toScreen(o.getWorldPosition(new THREE.Vector3()))
    return { cx: x, cy: y, rx: 44, ry: 30 }
  }
  const b = new THREE.Box3().setFromObject(o), xs: number[] = [], ys: number[] = []
  for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) {
    const [sx, sy] = toScreen(new THREE.Vector3(x, y, z)); xs.push(sx); ys.push(sy)
  }
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys)
  return { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, rx: Math.max(30, (maxX - minX) / 2 + 14), ry: Math.max(30, (maxY - minY) / 2 + 14) }
}
function wobbly({ cx, cy, rx, ry }: { cx: number; cy: number; rx: number; ry: number }) {
  let d = ''
  for (let i = 0; i <= 64; i++) {
    const t = i / 64 * Math.PI * 2.15 - 0.4
    const w = 1 + 0.06 * Math.sin(t * 2) + 0.04 * Math.sin(t * 3 + 1) + 0.05 * (i / 64)
    d += `${i ? 'L' : 'M'}${(cx + Math.cos(t) * rx * w).toFixed(1)} ${(cy + Math.sin(t) * ry * w).toFixed(1)}`
  }
  return d
}
function setFocus(id: string | null) {
  ink.value!.innerHTML = ''
  circle = null
  focus = id ? parts.get(id) ?? null : null
  if (!focus) return
  circle = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  ink.value!.appendChild(circle)
  circle.setAttribute('d', wobbly(screenBox(focus)))
  const len = circle.getTotalLength()
  circle.style.strokeDasharray = `${len}`
  circle.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }], { duration: 650, easing: 'ease-out', fill: 'forwards' })
}

function build(scene: Scene) {
  for (const o of parts.values()) world.remove(o)
  world.children.filter((c) => (c as THREE.Points).isPoints || c.userData.shadow).forEach((c) => world.remove(c))
  labels.domElement.innerHTML = ''
  parts = new Map()
  ticks = []
  playedUpTo = -1
  unfoldIndex = 0
  const pre = new THREE.Box3()
  for (const p of scene.parts) pre.expandByPoint(new THREE.Vector3(...p.pos))
  unfoldFrom = pre.getCenter(new THREE.Vector3())
  for (const p of scene.parts) {
    const o = makePart(p)
    parts.set(p.id, o)
    world.add(o)
  }
  // cutaway: a solid that contains other parts turns to glass so you can see inside
  for (const [id, o] of parts) {
    const m = o as THREE.Mesh
    if (!m.isMesh) continue
    const box = new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(...m.userData.part.pos), new THREE.Vector3(...m.userData.part.size.map((v: number) => Math.abs(v) || 1)))
    const holds = scene.parts.some((q) => q.id !== id && q.shape !== 'label' && box.containsPoint(new THREE.Vector3(...q.pos)))
    if (holds) {
      const mat = m.material as THREE.MeshPhysicalMaterial
      Object.assign(mat, { transparent: true, opacity: 0.07, depthWrite: false, roughness: 0.1 })
      m.renderOrder = 2
      // blueprint outline so the shell still reads as a shape
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 30), new THREE.LineBasicMaterial({ color: '#5b5bf6', transparent: true, opacity: 0.35 }))
      m.add(edges)
    }
  }
  // fit camera to every part (including ones revealed later)
  const box = new THREE.Box3()
  for (const p of scene.parts) {
    const r = Math.max(0.3, ...p.size.map(Math.abs)) / 2
    const c = new THREE.Vector3(...p.pos)
    box.expandByPoint(c.clone().addScalar(r)); box.expandByPoint(c.clone().subScalar(r))
  }
  const center = box.getCenter(new THREE.Vector3())
  const radius = Math.max(1, box.getSize(new THREE.Vector3()).length() / 2)
  const aspect = camera.aspect
  const dist = radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * Math.max(0.85, 0.8 / aspect)
  // a soft contact shadow under the model so it sits on something
  const sc = document.createElement('canvas'); sc.width = sc.height = 128
  const sg = sc.getContext('2d')!, sr = sg.createRadialGradient(64, 64, 0, 64, 64, 64)
  sr.addColorStop(0, 'rgba(60,50,140,0.28)'); sr.addColorStop(1, 'rgba(60,50,140,0)')
  sg.fillStyle = sr; sg.fillRect(0, 0, 128, 128)
  const size = box.getSize(new THREE.Vector3())
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(size.x, size.z) * 1.6 + 1, Math.max(size.x, size.z) * 1.6 + 1),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false }))
  shadow.rotation.x = -Math.PI / 2
  shadow.position.set(center.x, box.min.y - 0.05, center.z)
  shadow.userData.shadow = true
  world.add(shadow)

  // leave room for the orb (top) and captions (bottom): pull back and aim a bit low so the model sits high-center
  const framed = dist * 1.18
  fit = { center, dist: framed }
  controls.target.set(center.x, center.y - radius * 0.06, center.z)
  camera.position.set(center.x + framed * 0.3, center.y + framed * 0.28, center.z + framed)
  playTo(props.step)
}

function playTo(step: number) {
  const steps = props.scene.steps
  for (let i = playedUpTo + 1; i <= step && i < steps.length; i++) steps[i]!.ops.forEach(runOp)
  playedUpTo = Math.max(playedUpTo, step)
  setFocus(steps[step]?.focus ?? null)
}

// tap (not drag) on a part -> ask about it
let down: [number, number] | null = null
const ray = new THREE.Raycaster()
function onDown(e: PointerEvent) { down = [e.clientX, e.clientY]; controls.autoRotate = false }
function onUp(e: PointerEvent) {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return
  const r = renderer.domElement.getBoundingClientRect()
  ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera)
  const meshes = [...parts.values()].filter((o) => (o as THREE.Mesh).isMesh && o.visible)
  const hit = ray.intersectObjects(meshes, false)[0]
  if (!hit) return
  const id = [...parts.entries()].find(([, o]) => o === hit.object)?.[0]
  if (id) { setFocus(id); emit('part', hit.object.userData.part.name) }
}

function resize() {
  const W = host.value!.clientWidth, H = host.value!.clientHeight
  camera.aspect = W / H
  camera.updateProjectionMatrix()
  renderer.setSize(W, H)
  labels.setSize(W, H)
}

onMounted(() => {
  const el = host.value!
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  renderer.setClearColor(0x000000, 0)
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  el.appendChild(renderer.domElement)
  labels = new CSS2DRenderer()
  Object.assign(labels.domElement.style, { position: 'absolute', inset: '0', pointerEvents: 'none' })
  el.appendChild(labels.domElement)

  world = new THREE.Scene()
  world.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
  camera = new THREE.PerspectiveCamera(45, 1, 0.1, 500)
  controls = new OrbitControls(camera, renderer.domElement)
  controls.enableDamping = true
  controls.autoRotate = true
  controls.autoRotateSpeed = 0.5

  world.add(new THREE.HemisphereLight('#ffffff', '#d9d4ff', 1.2))
  const key = new THREE.DirectionalLight('#ffffff', 1.6)
  key.position.set(4, 8, 6)
  world.add(key)

  resize()
  build(props.scene)
  renderer.domElement.addEventListener('pointerdown', onDown)
  renderer.domElement.addEventListener('pointerup', onUp)
  window.addEventListener('resize', resize)

  renderer.setAnimationLoop(() => {
    const dt = clock.getDelta(), t = clock.elapsedTime
    for (const f of ticks) f(t, dt)
    controls.update()
    if (focus && circle) circle.setAttribute('d', wobbly(screenBox(focus)))
    renderer.render(world, camera)
    labels.render(world, camera)
  })
})

watch(() => props.scene, (s) => build(s))
watch(() => props.step, (s) => playTo(s))

onBeforeUnmount(() => {
  window.removeEventListener('resize', resize)
  renderer?.setAnimationLoop(null)
  renderer?.dispose()
})
</script>

<template>
  <div ref="host" class="relative h-full w-full overflow-hidden touch-none">
    <svg ref="ink" class="hx-ink pointer-events-none absolute inset-0 z-10 h-full w-full" />
  </div>
</template>

<style>
.hx-label {
  color: #0e0e12;
  font-weight: 600;
  font-size: 11px;
  letter-spacing: 0.01em;
  background: rgb(255 255 255 / 0.9);
  backdrop-filter: blur(6px);
  padding: 3px 9px;
  border-radius: 999px;
  white-space: nowrap;
  box-shadow: 0 4px 14px rgb(14 14 18 / 0.12);
}
.hx-ink path {
  fill: none;
  stroke: #5b5bf6;
  stroke-width: 3.2;
  stroke-linecap: round;
  filter: drop-shadow(0 2px 6px rgb(91 91 246 / 0.3));
}
</style>
