<script setup lang="ts">
// Soft drifting aurora + floating specks behind everything.
const specks = ref<{ x: number; y: number; s: number; d: number; delay: number }[]>([])
onMounted(() => {
  specks.value = Array.from({ length: 16 }, () => ({
    x: Math.random() * 100,
    y: Math.random() * 100,
    s: 2 + Math.random() * 3,
    d: 9 + Math.random() * 10,
    delay: -Math.random() * 12,
  }))
})
</script>

<template>
  <div class="aurora pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
    <div class="blob blob-violet" />
    <div class="blob blob-pink" />
    <span
      v-for="(p, i) in specks"
      :key="i"
      class="speck"
      :style="{ left: `${p.x}%`, top: `${p.y}%`, width: `${p.s}px`, height: `${p.s}px`, animationDuration: `${p.d}s`, animationDelay: `${p.delay}s` }"
    />
  </div>
</template>

<style scoped>
.blob {
  position: absolute;
  border-radius: 50%;
  filter: blur(70px);
  opacity: 0.55;
}
.blob-violet {
  width: 70vmax;
  height: 70vmax;
  right: -38vmax;
  top: 8%;
  background: radial-gradient(circle, #8b7bff 0%, #b7a8ff 40%, transparent 70%);
  animation: drift-a 18s ease-in-out infinite;
}
.blob-pink {
  width: 50vmax;
  height: 50vmax;
  left: -28vmax;
  bottom: -10%;
  background: radial-gradient(circle, #ffb3d6 0%, #ffd6e8 40%, transparent 70%);
  opacity: 0.45;
  animation: drift-b 22s ease-in-out infinite;
}
.speck {
  position: absolute;
  border-radius: 50%;
  background: #6d63ff;
  opacity: 0.5;
  animation-name: speck;
  animation-timing-function: ease-in-out;
  animation-iteration-count: infinite;
}
@keyframes drift-a {
  0%, 100% { transform: translate(0, 0) scale(1); }
  50% { transform: translate(-12vmax, 10vmax) scale(1.12); }
}
@keyframes drift-b {
  0%, 100% { transform: translate(0, 0) scale(1); }
  50% { transform: translate(10vmax, -8vmax) scale(1.08); }
}
@keyframes speck {
  0%, 100% { transform: translate(0, 0); opacity: 0.15; }
  50% { transform: translate(14px, -22px); opacity: 0.6; }
}
</style>
