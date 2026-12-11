<script setup lang="ts">
// Iridescent glass orb (pure CSS). `level` 0..1 makes it breathe with the voice.
const props = withDefaults(defineProps<{ size?: number; level?: number; thinking?: boolean }>(), { size: 220, level: 0, thinking: false })
const style = computed(() => ({
  '--size': `${props.size}px`,
  '--level': props.level.toFixed(3),
}))
</script>

<template>
  <div class="orb" :class="{ thinking }" :style="style" aria-hidden="true">
    <div class="orb-glow" />
    <div class="orb-body">
      <div class="orb-swirl" />
      <div class="orb-swirl orb-swirl-2" />
      <div class="orb-shine" />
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
  animation: breathe 5s ease-in-out infinite;
}
.orb-glow {
  position: absolute;
  inset: -30%;
  border-radius: 50%;
  background: radial-gradient(circle, rgb(255 214 222 / calc(0.45 + var(--level) * 0.5)) 0%, rgb(255 160 170 / 0.18) 40%, transparent 70%);
  filter: blur(18px);
}
.orb-body {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  overflow: hidden;
  background:
    radial-gradient(circle at 50% 120%, #ffd2e6 0%, transparent 55%),
    radial-gradient(circle at 30% 30%, #fff 0%, #ffe7f1 18%, transparent 45%),
    linear-gradient(160deg, #ff9ccb 0%, #c69bff 45%, #8fd8ff 75%, #ffc3a6 100%);
  box-shadow:
    inset 0 -18px 40px rgb(255 255 255 / 0.55),
    inset 0 10px 30px rgb(120 60 160 / 0.25),
    0 20px 60px rgb(120 20 40 / 0.25);
}
.orb-swirl {
  position: absolute;
  inset: -25%;
  background: conic-gradient(from 0deg, #ff7eb6, #b69cff, #7fd6ff, #ffd0a8, #ff7eb6);
  opacity: 0.55;
  filter: blur(22px);
  mix-blend-mode: soft-light;
  animation: spin 9s linear infinite;
}
.orb-swirl-2 {
  inset: -10%;
  background: conic-gradient(from 120deg, transparent, #fff 20%, transparent 40%, #ff9fd0 70%, transparent);
  opacity: 0.45;
  mix-blend-mode: overlay;
  animation-duration: 6s;
  animation-direction: reverse;
}
.orb-shine {
  position: absolute;
  left: 18%;
  top: 10%;
  width: 46%;
  height: 28%;
  border-radius: 50%;
  background: linear-gradient(180deg, rgb(255 255 255 / 0.9), rgb(255 255 255 / 0));
  filter: blur(2px);
  transform: rotate(-18deg);
}
.thinking .orb-swirl { animation-duration: 1.6s; opacity: 0.85; }
.thinking .orb-swirl-2 { animation-duration: 1.1s; }
.thinking { animation: breathe 1.4s ease-in-out infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
@keyframes breathe { 0%, 100% { translate: 0 0; } 50% { translate: 0 -6px; } }
</style>
