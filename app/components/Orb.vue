<script setup lang="ts">
// heyxavi's character: an iridescent glass orb with eyes.
// `level` 0..1 makes it breathe with the voice; eyes blink and follow the pointer.
const props = withDefaults(defineProps<{ size?: number; level?: number; thinking?: boolean; ripple?: number }>(), {
  size: 220, level: 0, thinking: false, ripple: 0,
})

const look = reactive({ x: 0, y: 0 })
const blink = ref(false)
const el = ref<HTMLDivElement>()
const rings = ref<number[]>([])

function onMove(e: PointerEvent) {
  const r = el.value?.getBoundingClientRect()
  if (!r) return
  const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2)
  const d = Math.hypot(dx, dy) || 1
  const k = Math.min(1, d / 400)
  look.x = (dx / d) * k
  look.y = (dy / d) * k
}

let blinkTimer: ReturnType<typeof setTimeout> | undefined
function scheduleBlink() {
  blinkTimer = setTimeout(() => {
    blink.value = true
    setTimeout(() => { blink.value = false; scheduleBlink() }, 140)
  }, 2200 + Math.random() * 3200)
}

// each change of `ripple` sends one ring out of the orb
watch(() => props.ripple, () => {
  const id = Date.now()
  rings.value = [...rings.value.slice(-2), id] // never more than 3 rings at once
  setTimeout(() => { rings.value = rings.value.filter((r) => r !== id) }, 1600)
})

onMounted(() => { window.addEventListener('pointermove', onMove); scheduleBlink() })
onBeforeUnmount(() => { window.removeEventListener('pointermove', onMove); clearTimeout(blinkTimer) })

const style = computed(() => ({
  '--size': `${props.size}px`,
  '--level': props.level.toFixed(3),
  '--lx': (look.x * props.size * 0.07).toFixed(1) + 'px',
  '--ly': (look.y * props.size * 0.06).toFixed(1) + 'px',
}))
</script>

<template>
  <div ref="el" class="orb" :class="{ thinking }" :style="style" aria-hidden="true">
    <span v-for="r in rings" :key="r" class="orb-ring" />
    <div class="orb-glow" />
    <div class="orb-body">
      <div class="orb-swirl" />
      <div class="orb-swirl orb-swirl-2" />
      <div class="orb-shine" />
      <div class="orb-eyes" :class="{ blink }">
        <i /><i />
      </div>
    </div>
  </div>
</template>

<style scoped>
.orb {
  position: relative;
  width: var(--size);
  height: var(--size);
  transform: scale(calc(1 + var(--level) * 0.14));
  transition: width 0.9s cubic-bezier(.2,.8,.2,1), height 0.9s cubic-bezier(.2,.8,.2,1), transform 0.08s linear;
  animation: float 5s ease-in-out infinite;
}
.orb-ring {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  border: 1.5px solid rgb(91 91 246 / 0.45);
  animation: ring 1.6s cubic-bezier(.2,.7,.3,1) forwards;
  pointer-events: none;
}
.orb-glow {
  position: absolute;
  inset: -30%;
  border-radius: 50%;
  background: radial-gradient(circle, rgb(214 200 255 / calc(0.5 + var(--level) * 0.5)) 0%, rgb(255 180 214 / 0.18) 40%, transparent 70%);
  filter: blur(18px);
}
.orb-body {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  overflow: hidden;
  background:
    radial-gradient(circle at 50% 120%, #ffd2e6 0%, transparent 55%),
    radial-gradient(circle at 30% 28%, #fff 0%, #f3edff 20%, transparent 48%),
    linear-gradient(160deg, #ffb0d6 0%, #b9a6ff 45%, #9ed9ff 78%, #ffd0bb 100%);
  box-shadow:
    inset 0 -18px 40px rgb(255 255 255 / 0.6),
    inset 0 10px 30px rgb(90 70 180 / 0.22),
    0 24px 60px rgb(91 91 246 / 0.22);
}
.orb-swirl {
  position: absolute;
  inset: -25%;
  background: conic-gradient(from 0deg, #ff8cc0, #a996ff, #7fd0ff, #ffd0a8, #ff8cc0);
  opacity: 0.5;
  filter: blur(22px);
  mix-blend-mode: soft-light;
  animation: spin 9s linear infinite;
}
.orb-swirl-2 {
  inset: -10%;
  background: conic-gradient(from 120deg, transparent, #fff 20%, transparent 40%, #c8b8ff 70%, transparent);
  opacity: 0.45;
  mix-blend-mode: overlay;
  animation-duration: 6s;
  animation-direction: reverse;
}
.orb-shine {
  position: absolute;
  left: 16%;
  top: 9%;
  width: 46%;
  height: 26%;
  border-radius: 50%;
  background: linear-gradient(180deg, rgb(255 255 255 / 0.9), rgb(255 255 255 / 0));
  filter: blur(2px);
  transform: rotate(-18deg);
}
.orb-eyes {
  position: absolute;
  left: 50%;
  top: 50%;
  display: flex;
  gap: calc(var(--size) * 0.13);
  transform: translate(calc(-50% + var(--lx)), calc(-42% + var(--ly)));
  transition: transform 0.25s ease-out;
}
.orb-eyes i {
  display: block;
  width: calc(var(--size) * 0.085);
  height: calc(var(--size) * 0.17);
  border-radius: 999px;
  background: linear-gradient(180deg, #2a2a66, #15153a);
  box-shadow: inset calc(var(--size) * 0.012) calc(var(--size) * 0.02) 0 rgb(255 255 255 / 0.35);
  transition: transform 0.08s ease-in;
}
.orb-eyes.blink i { transform: scaleY(0.1); }
.thinking .orb-swirl { animation-duration: 1.6s; opacity: 0.8; }
.thinking .orb-swirl-2 { animation-duration: 1.1s; }
.thinking .orb-eyes i { animation: think 1.4s ease-in-out infinite; }
.thinking { animation: float 1.4s ease-in-out infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
@keyframes float { 0%, 100% { translate: 0 0; } 50% { translate: 0 -6px; } }
@keyframes ring { from { transform: scale(1); opacity: 0.9; } to { transform: scale(2.6); opacity: 0; } }
@keyframes think { 0%, 100% { translate: -3px -2px; } 50% { translate: 3px -2px; } }
</style>
