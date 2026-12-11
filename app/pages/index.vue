<script setup lang="ts">
import type { Explanation } from '~/utils/scene'
import { stepDurationMs } from '~/utils/scene'

const route = useRoute()
const router = useRouter()
const { explain, load, speak, loading, error } = useExplain()
const { items, total } = useGallery()

const question = ref('')
const current = ref<Explanation | null>(null)
const step = ref(0)
const playing = ref(false)
const askInput = ref<{ inputRef?: HTMLInputElement } | null>(null)
const partHint = ref(true)

const suggestions = [
  '¿Cómo funciona un volcán?',
  '¿Qué es un agujero negro?',
  '¿Cómo funciona el WiFi?',
  '¿Cómo hacen las plantas su comida?',
  '¿Cómo viaja un mensaje por internet?',
]

const steps = computed(() => current.value?.scene.steps ?? [])
const caption = computed(() => steps.value[step.value]?.say ?? '')

// --- narration: Fish voice per step when ready, otherwise reading-time timer ---
const voice = ref<string[] | null>(null)
const voiceLoading = ref(false)
let audio: HTMLAudioElement | null = null
let timer: ReturnType<typeof setTimeout> | undefined

// Phones only allow audio that starts from a tap: prime the element during the tap.
const SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA='
function unlockAudio() {
  audio ??= new Audio()
  audio.src = SILENT
  audio.play().catch(() => {})
}

function next() {
  if (step.value < steps.value.length - 1) { step.value++; playStep() } else playing.value = false
}

function playStep() {
  clearTimeout(timer)
  audio?.pause()
  if (!playing.value || !steps.value.length) return
  const url = voice.value?.[step.value]
  if (url && audio) {
    audio.src = url
    audio.onended = () => setTimeout(next, 350)
    audio.play().catch(() => { timer = setTimeout(next, stepDurationMs(caption.value)) })
  } else {
    timer = setTimeout(next, stepDurationMs(caption.value))
  }
}

function stop() { clearTimeout(timer); audio?.pause(); playing.value = false }

async function open(e: Explanation) {
  current.value = e
  step.value = 0
  voice.value = null
  playing.value = true
  if (route.query.e !== e.id) router.replace({ query: { e: e.id } })
  voiceLoading.value = true
  playStep()
  const urls = await speak(e.id)
  voiceLoading.value = false
  if (current.value?.id !== e.id) return
  voice.value = urls
  if (urls && playing.value) playStep() // restart the current step with the voice
}

async function ask(q = question.value, context?: string) {
  q = q.trim()
  if (q.length < 3 || loading.value) return
  unlockAudio()
  question.value = q
  const e = await explain(q, context)
  if (e) open(e)
}

async function openById(id: string) {
  unlockAudio()
  const e = await load(id)
  if (e) { question.value = e.question; open(e) }
}

function close() {
  stop()
  current.value = null
  router.replace({ query: {} })
}

function go(delta: number) {
  stop()
  step.value = Math.min(Math.max(step.value + delta, 0), steps.value.length - 1)
}
function replay() { unlockAudio(); step.value = 0; playing.value = true; playStep() }

function onPart(name: string) {
  partHint.value = false
  if (!current.value) return
  stop()
  ask(`¿Qué es ${name} y qué hace?`, `${current.value.title} → ${name}`)
}

// ⌘X / Ctrl+X with nothing selected opens the ask bar
function onKey(e: KeyboardEvent) {
  if (e.key.toLowerCase() === 'x' && (e.metaKey || e.ctrlKey) && !window.getSelection()?.toString()) {
    e.preventDefault()
    if (current.value) close()
    nextTick(() => askInput.value?.inputRef?.focus())
  }
  if (e.key === 'Escape' && current.value) close()
}
onMounted(() => {
  window.addEventListener('keydown', onKey)
  if (typeof route.query.e === 'string') openById(route.query.e)
})
onBeforeUnmount(() => { window.removeEventListener('keydown', onKey); stop() })

const isMac = computed(() => import.meta.client && /Mac|iPhone|iPad/.test(navigator.platform))
const ago = (iso: string) => {
  const s = (Date.now() - new Date(iso).getTime()) / 1000
  return s < 60 ? 'ahora' : s < 3600 ? `hace ${Math.floor(s / 60)} min` : `hace ${Math.floor(s / 3600)} h`
}
</script>

<template>
  <div class="min-h-[100dvh] flex flex-col">
    <!-- Player -->
    <div v-if="current" class="fixed inset-0 z-40 bg-[#0b0d12]">
      <ScenePlayer :scene="current.scene" :step="step" class="absolute inset-0" @part="onPart" />

      <header class="absolute inset-x-0 top-0 z-20 flex items-start gap-3 p-4 pointer-events-none">
        <div class="flex-1 min-w-0 pointer-events-auto">
          <p class="text-xs text-white/50 truncate">{{ current.question }}</p>
          <h2 class="text-lg font-semibold leading-tight">{{ current.title }}</h2>
          <p class="mt-1 text-xs text-[#ffd84d]">Paso {{ step + 1 }} / {{ steps.length }}<span v-if="voiceLoading" class="ml-2 text-white/40">· preparando voz…</span></p>
        </div>
        <UButton icon="i-lucide-x" color="neutral" variant="soft" class="pointer-events-auto rounded-full" aria-label="Cerrar" @click="close" />
      </header>

      <div v-if="loading" class="absolute inset-x-0 top-24 z-20 flex justify-center">
        <span class="hx-shimmer px-4 py-1.5 text-sm">Preparando la explicación…</span>
      </div>

      <footer class="absolute inset-x-0 bottom-0 z-20 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-black/80 via-black/50 to-transparent">
        <p :key="step" class="hx-caption mx-auto max-w-xl text-center text-lg leading-snug">{{ caption }}</p>
        <p v-if="partHint && step >= 1" class="mt-2 text-center text-xs text-white/50">Toca cualquier pieza para preguntar por ella</p>
        <div class="mt-3 flex items-center justify-center gap-2">
          <UButton icon="i-lucide-chevron-left" color="neutral" variant="soft" class="rounded-full" :disabled="step === 0" aria-label="Anterior" @click="go(-1)" />
          <UButton icon="i-lucide-rotate-ccw" color="neutral" variant="soft" class="rounded-full" aria-label="Repetir" @click="replay" />
          <UButton icon="i-lucide-chevron-right" color="neutral" variant="soft" class="rounded-full" :disabled="step >= steps.length - 1" aria-label="Siguiente" @click="go(1)" />
        </div>
      </footer>
    </div>

    <!-- Home -->
    <main class="mx-auto w-full max-w-[560px] flex-1 px-4 pt-[12vh] pb-10">
      <div class="flex items-center gap-2">
        <img src="/icon.svg" alt="" class="h-8 w-8">
        <span class="text-xl font-semibold tracking-tight">heyxavi</span>
      </div>
      <h1 class="mt-6 text-3xl font-semibold leading-tight">Pregunta lo que sea.<br><span class="text-[#ffd84d]">Míralo en 3D.</span></h1>
      <p class="mt-2 text-white/60">Te lo explico en un minuto con un modelo 3D animado que puedes girar y tocar.</p>

      <form class="mt-6 flex gap-2" @submit.prevent="ask()">
        <UInput
          ref="askInput"
          v-model="question"
          size="xl"
          class="flex-1"
          :ui="{ base: 'rounded-2xl' }"
          placeholder="¿Cómo funciona…?"
          icon="i-lucide-sparkles"
          maxlength="200"
          :disabled="loading"
        />
        <UButton type="submit" size="xl" class="rounded-2xl" :loading="loading" :disabled="question.trim().length < 3" label="Explícame" />
      </form>
      <p class="mt-2 text-xs text-white/40">Atajo: <kbd class="rounded bg-white/10 px-1">{{ isMac ? '⌘' : 'Ctrl' }}</kbd>+<kbd class="rounded bg-white/10 px-1">X</kbd> en cualquier momento</p>
      <p v-if="loading" class="hx-shimmer mt-4 text-sm text-white/70">Armando tu modelo 3D… (unos 10 segundos)</p>
      <p v-if="error" class="mt-4 text-sm text-red-400">{{ error }}</p>

      <div class="mt-6 flex flex-wrap gap-2">
        <UButton v-for="s in suggestions" :key="s" color="neutral" variant="soft" size="sm" class="rounded-full" :disabled="loading" @click="ask(s)">{{ s }}</UButton>
      </div>

      <section class="mt-10">
        <div class="flex items-baseline justify-between">
          <h3 class="font-semibold">En vivo</h3>
          <span class="text-xs text-white/50"><span class="mr-1 inline-block h-2 w-2 animate-pulse rounded-full bg-green-400" />{{ total }} {{ total === 1 ? 'explicación' : 'explicaciones' }}</span>
        </div>
        <ul class="mt-3 space-y-2">
          <li v-for="g in items" :key="g.id">
            <button class="w-full rounded-2xl bg-white/5 px-4 py-3 text-left transition hover:bg-white/10" @click="openById(g.id)">
              <p class="font-medium">{{ g.title }}</p>
              <p class="text-xs text-white/50">{{ g.question }} · {{ ago(g.created_at) }} · {{ g.views }} 👀</p>
            </button>
          </li>
          <li v-if="!items.length" class="text-sm text-white/40">Sé el primero en preguntar algo.</li>
        </ul>
      </section>
    </main>

    <footer class="pb-6 text-center text-xs text-white/30">Hecho en Builder Day San Salvador · Supabase + three.js</footer>
  </div>
</template>

<style>
.hx-caption { animation: hx-in 0.35s ease-out; }
@keyframes hx-in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
.hx-shimmer {
  background-image: linear-gradient(90deg, rgb(255 255 255 / 0.5), #fff, rgb(255 255 255 / 0.5));
  background-size: 200% 100%;
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  animation: hx-shimmer 1.6s linear infinite;
}
@keyframes hx-shimmer { to { background-position: -200% 0; } }
</style>
