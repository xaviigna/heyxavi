<script setup lang="ts">
import type { Explanation } from '~/utils/scene'
import { stepDurationMs } from '~/utils/scene'

type Mode = 'idle' | 'thinking' | 'playing'

const route = useRoute()
const router = useRouter()
const { explain, load, speak, error } = useExplain()
const { items, total } = useGallery(1)

const mode = ref<Mode>('idle')
const question = ref('')
const asked = ref('') // what the orb is thinking about (input stays free)
const current = ref<Explanation | null>(null)
const step = ref(0)
const playing = ref(false)
const inputEl = ref<HTMLInputElement>()

const steps = computed(() => current.value?.scene.steps ?? [])
const words = computed(() => (steps.value[step.value]?.say ?? '').split(/\s+/).filter(Boolean))
const shownWords = ref(0)
const level = ref(0) // voice loudness 0..1 → orb pulse
const ripple = ref(0) // bump → a ring pulses out of the orb
watch(mode, () => { ripple.value++ })

// ---------- audio: Fish voice per step, analysed to drive the orb ----------
const voice = ref<string[] | null>(null)
let audio: HTMLAudioElement | null = null
let analyser: AnalyserNode | null = null
let ctx: AudioContext | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let stepStart = 0
let stepMs = 0
const SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA='

// Phones only allow audio started from a tap: set everything up during the tap.
function unlockAudio() {
  if (!audio) {
    audio = new Audio()
    audio.crossOrigin = 'anonymous'
    try {
      ctx = new AudioContext()
      const src = ctx.createMediaElementSource(audio)
      analyser = ctx.createAnalyser()
      analyser.fftSize = 256
      src.connect(analyser)
      analyser.connect(ctx.destination)
    } catch { analyser = null }
  }
  ctx?.resume()
  audio.src = SILENT
  audio.play().catch(() => {})
}

function next() {
  if (step.value < steps.value.length - 1) { step.value++; playStep() } else { playing.value = false; shownWords.value = words.value.length }
}

function playStep() {
  clearTimeout(timer)
  audio?.pause()
  shownWords.value = 0
  stepStart = performance.now()
  stepMs = stepDurationMs(words.value.join(' '))
  if (!playing.value) return
  const url = voice.value?.[step.value]
  if (url && audio) {
    // later steps may still be generating: retry a few times, then fall back to captions only
    const s = step.value
    let tries = 0
    const attempt = () => {
      if (!audio || step.value !== s || !playing.value) return
      audio.src = `${url}?t=${tries}`
      audio.play().catch(() => {
        if (++tries < 6) timer = setTimeout(attempt, 600)
        else { stepStart = performance.now(); timer = setTimeout(next, stepMs) }
      })
    }
    audio.onended = () => setTimeout(next, 350)
    audio.onloadedmetadata = () => { if (audio && Number.isFinite(audio.duration)) { stepMs = audio.duration * 1000; stepStart = performance.now() } }
    attempt()
  } else {
    timer = setTimeout(next, stepMs)
  }
}

function stop() { clearTimeout(timer); audio?.pause(); playing.value = false }

// one animation loop: word-by-word captions + orb loudness
let raf = 0
const buf = new Uint8Array(128)
function loop() {
  raf = requestAnimationFrame(loop)
  if (playing.value && words.value.length) {
    const byTime = (performance.now() - stepStart) / stepMs
    const byAudio = audio && audio.duration ? audio.currentTime / audio.duration : 0
    const p = Math.max(byTime, byAudio)
    shownWords.value = Math.min(words.value.length, Math.ceil(p * words.value.length * 1.2))
  }
  let target = 0
  if (analyser && audio && !audio.paused) {
    analyser.getByteFrequencyData(buf)
    target = Math.min(1, buf.reduce((a, b) => a + b, 0) / buf.length / 90)
  }
  level.value += (target - level.value) * 0.25
}

// ---------- flow ----------
async function open(e: Explanation) {
  question.value = ''
  current.value = e
  step.value = 0
  voice.value = null
  mode.value = 'playing'
  if (route.query.e !== e.id) router.replace({ query: { e: e.id } })
  const urls = await speak(e.id) // wait for voice so the first words are spoken, not just read
  if (current.value?.id !== e.id) return
  voice.value = urls
  playing.value = true
  playStep()
}

async function ask(q = question.value, context?: string) {
  q = q.trim()
  if (q.length < 3 || mode.value === 'thinking') return
  unlockAudio()
  stop()
  asked.value = q
  mode.value = 'thinking'
  inputEl.value?.blur()
  const e = await explain(q, context)
  if (e) open(e)
  else mode.value = current.value ? 'playing' : 'idle'
}

async function openById(id: string) {
  unlockAudio()
  mode.value = 'thinking'
  asked.value = items.value.find((i) => i.id === id)?.question ?? ''
  const e = await load(id)
  if (e) open(e)
  else mode.value = 'idle'
}

function close() {
  stop()
  current.value = null
  mode.value = 'idle'
  question.value = ''
  router.replace({ query: {} })
}

function replay() { unlockAudio(); step.value = 0; playing.value = true; playStep() }

function onPart(name: string) {
  if (!current.value) return
  ask(`What is the ${name} and what does it do?`, `${current.value.title} → ${name}`)
}

// ---------- voice input (Web Speech API) ----------
interface Recognizer { start(): void; stop(): void; lang: string; interimResults: boolean; onresult: ((e: any) => void) | null; onend: (() => void) | null }
const listening = ref(false)
const canListen = ref(false)
let recog: Recognizer | null = null
function listen() {
  if (!recog) return
  unlockAudio()
  if (listening.value) { recog.stop(); return }
  question.value = ''
  listening.value = true
  recog.start()
}

// ⌘X (Mac) / Ctrl+X (others) wakes heyxavi and starts listening; again = stop & send.
// Skipped only when the user really is cutting selected text.
function hasTextToCut() {
  const a = document.activeElement as HTMLInputElement | null
  if (a && 'selectionStart' in a && a.selectionStart !== a.selectionEnd) return true
  return !!window.getSelection()?.toString()
}
function wake() {
  ripple.value++
  if (mode.value === 'playing') { stop(); current.value = null; mode.value = 'idle'; router.replace({ query: {} }) }
  if (recog) listen()
  else nextTick(() => inputEl.value?.focus())
}
function onKey(e: KeyboardEvent) {
  if (e.code === 'KeyX' && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && !hasTextToCut()) {
    e.preventDefault()
    e.stopPropagation()
    if (!e.repeat) wake() // holding the keys auto-repeats keydown: act once per press
    return
  }
  if (e.key === 'Escape') {
    if (listening.value) recog?.stop()
    else if (mode.value === 'playing') close()
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKey, true)
  raf = requestAnimationFrame(loop)
  setTimeout(() => ripple.value++, 400)
  const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
  if (SR) {
    const r: Recognizer = new SR()
    r.lang = navigator.language?.startsWith('es') ? 'es-ES' : 'en-US'
    r.interimResults = true
    r.onresult = (e: any) => { question.value = Array.from(e.results as ArrayLike<any>).map((x: any) => x[0].transcript).join('') }
    r.onend = () => { listening.value = false; if (question.value.trim().length >= 3) ask() }
    ;(r as any).onerror = () => { listening.value = false; nextTick(() => inputEl.value?.focus()) }
    recog = r
    canListen.value = true
  }
  if (typeof route.query.e === 'string') openById(route.query.e)
})
onBeforeUnmount(() => { window.removeEventListener('keydown', onKey, true); cancelAnimationFrame(raf); stop() })

const isMac = computed(() => import.meta.client && /Mac|iPhone|iPad/.test(navigator.platform))
const latest = computed(() => items.value[0])
</script>

<template>
  <div class="hx-screen fixed inset-0 overflow-hidden select-none">
    <Aurora />
    <!-- the 3D model unfolds behind everything -->
    <Transition name="fade">
      <ScenePlayer v-if="current && mode === 'playing'" :key="current.id" :scene="current.scene" :step="step" class="absolute inset-0" @part="onPart" />
    </Transition>

    <header class="absolute inset-x-0 top-0 z-20 flex items-center justify-between px-5 pt-[max(1rem,env(safe-area-inset-top))]">
      <button class="hx-logo" aria-label="heyxavi home" @click="close"><img src="/hey-mark.svg" alt="hey" class="hx-badge"><span class="hx-logo-rest">xavi</span></button>
      <button v-if="mode === 'playing'" class="hx-ghost" aria-label="Close" @click="close">
        <UIcon name="i-lucide-x" class="size-5" />
      </button>
      <span v-else-if="total" class="text-xs text-[var(--hx-muted)]">{{ total }} {{ total === 1 ? 'explanation' : 'explanations' }}</span>
    </header>

    <!-- the orb: centered when idle/thinking, small at the top while explaining -->
    <div class="hx-orb-wrap pointer-events-none absolute left-1/2 z-10" :class="mode === 'playing' ? 'top-[60px]' : 'top-[20%]'">
      <Orb :size="mode === 'playing' ? 64 : 190" :level="listening ? Math.max(level, 0.35) : level" :thinking="mode === 'thinking' || listening" :ripple="ripple" />
    </div>

    <!-- one center slot: the old text fully leaves before the new one enters (no overlap) -->
    <Transition name="swap" mode="out-in">
      <div v-if="listening" key="listening" class="hx-center">
        <p class="hx-display text-[30px] leading-tight">{{ question || 'listening…' }}</p>
        <p class="mt-3 text-sm text-[var(--hx-muted)]">speak · {{ isMac ? '⌘' : 'Ctrl' }}+X or Esc to finish</p>
      </div>
      <div v-else-if="mode === 'thinking'" key="thinking" class="hx-center">
        <p class="hx-display text-[26px] leading-tight">“{{ asked }}”</p>
        <p class="hx-shimmer mt-3 text-sm">imagining it…</p>
      </div>
      <div v-else-if="mode === 'idle'" key="idle" class="hx-center">
        <h1 class="hx-display text-[40px] leading-[1.02]">
          <span class="hx-in" style="--d:0.15s">Ask,</span> <span class="hx-in" style="--d:0.3s">see,</span><br>
          <span class="hx-in text-[var(--hx-accent)]" style="--d:0.5s">understand.</span>
        </h1>
        <p class="hx-in mt-3 text-[16px] text-[var(--hx-muted)]" style="--d:0.75s">I explain anything in 3D, out loud, in a minute.</p>
        <div class="hx-keys hx-in mt-[100px]" style="--d:1.2s" aria-label="Keyboard shortcut">
          <kbd class="hx-key" :class="{ wide: !isMac }">{{ isMac ? '⌘' : 'Ctrl' }}</kbd>
          <span class="text-[var(--hx-muted)]">+</span>
          <kbd class="hx-key hx-key-x">X</kbd>
          <span class="ml-1 text-[14px] text-[var(--hx-muted)]">anywhere to talk to me</span>
        </div>
        <p v-if="latest" class="hx-whisper mt-5 text-[13px] text-[var(--hx-muted)]">
          someone asked
          <button class="underline decoration-dotted underline-offset-4" @click="openById(latest.id)">“{{ latest.question }}”</button>
        </p>
      </div>
    </Transition>

    <div v-if="mode === 'playing' && current" class="absolute inset-x-0 bottom-[104px] z-20 px-6 text-center">
      <p class="hx-caption mx-auto max-w-xl text-[23px] leading-[1.28]">
        <span v-for="(w, i) in words" :key="`${step}-${i}`" class="hx-word" :class="{ on: i < shownWords }">{{ `${w} ` }}</span>
      </p>
      <div class="mt-3 flex items-center justify-center gap-3 text-[var(--hx-muted)]">
        <span class="text-xs tabular-nums">{{ step + 1 }} / {{ steps.length }}</span>
        <button class="hx-ghost" aria-label="Replay" @click="replay"><UIcon name="i-lucide-rotate-ccw" class="size-4" /></button>
        <span class="text-xs">tap any part to ask about it</span>
      </div>
    </div>

    <form class="hx-pill absolute inset-x-4 z-30 mx-auto flex max-w-[560px] items-center gap-2" :class="{ 'hx-pill-center': mode === 'idle' }" @submit.prevent="ask()">
      <input
        ref="inputEl"
        v-model="question"
        :placeholder="listening ? 'listening…' : (mode === 'playing' ? 'ask something else…' : 'ask me anything…')"
        maxlength="200"
        enterkeyhint="send"
        class="min-w-0 flex-1 bg-transparent px-4 text-[16px] text-[var(--hx-ink)] outline-none placeholder:text-[#9a9aa6]"
      >
            <button v-if="canListen" type="button" class="hx-round" :class="{ live: listening }" :aria-label="listening ? 'Stop' : 'Talk'" @click="listen">
        <UIcon :name="listening ? 'i-lucide-audio-lines' : 'i-lucide-mic'" class="size-5" />
      </button>
      <button type="submit" class="hx-round hx-send" :disabled="question.trim().length < 3 || mode === 'thinking'" aria-label="Ask">
        <UIcon name="i-lucide-arrow-up" class="size-5" />
      </button>
    </form>

    <p v-if="error" class="absolute inset-x-0 bottom-24 z-30 text-center text-sm text-red-600">{{ error }}</p>
  </div>
</template>

<style>
.hx-screen {
  --hx-ink: #0e0e12;
  --hx-muted: #6b6b76;
  --hx-accent: #5b5bf6;
  color: var(--hx-ink);
  background-color: #fbfbfd;
  background-image: radial-gradient(circle, rgb(14 14 18 / 0.12) 1px, transparent 1.2px);
  background-size: 22px 22px;
  font-family: 'Inter Tight', 'Inter', system-ui, sans-serif;
}
.hx-display { font-weight: 700; letter-spacing: -0.035em; color: var(--hx-ink); }
.hx-logo { display: inline-flex; align-items: center; gap: 2px; font-weight: 700; font-size: 22px; line-height: 1; letter-spacing: -0.04em; color: var(--hx-ink); }
.hx-badge { height: 46px; width: auto; transform: rotate(-5deg); filter: drop-shadow(0 6px 12px rgb(91 91 246 / 0.35)); }
.hx-logo-rest { font-family: 'Gochi Hand', 'Comic Sans MS', cursive; font-weight: 400; font-size: 34px; letter-spacing: 0; padding-left: 6px; transform: rotate(-3deg) translateY(1px); }
.hx-orb-wrap { transform: translateX(-50%); transition: top 0.9s cubic-bezier(.2,.8,.2,1); }
.hx-pill {
  height: 60px;
  padding: 6px;
  border-radius: 999px;
  background: #fff;
  border: 1px solid rgb(14 14 18 / 0.07);
  box-shadow: 0 18px 50px rgb(91 91 246 / 0.16), 0 2px 6px rgb(14 14 18 / 0.05);
  bottom: max(1.25rem, env(safe-area-inset-bottom));
  transition: bottom 0.7s cubic-bezier(.2,.8,.2,1);
}
.hx-pill-center { bottom: calc(80% - 225px - 196px); animation: blurin 0.9s cubic-bezier(.2,.7,.2,1) both 0.9s; }
.hx-round {
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  flex: none;
  border-radius: 999px;
  color: var(--hx-ink);
  background: rgb(14 14 18 / 0.05);
  transition: transform 0.15s, background 0.2s;
}
.hx-round:active { transform: scale(0.92); }
.hx-round.live { background: var(--hx-accent); color: #fff; animation: pulse 1.2s ease-in-out infinite; }
.hx-send { background: #0e0e12; color: #fff; }
.hx-send:disabled { background: rgb(14 14 18 / 0.08); color: rgb(14 14 18 / 0.35); }
.hx-ghost { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 999px; color: var(--hx-ink); background: rgb(14 14 18 / 0.06); }
.hx-caption { font-weight: 600; letter-spacing: -0.02em; color: var(--hx-ink); text-shadow: 0 1px 12px rgb(251 251 253 / 0.9); }
.hx-word { white-space: pre-wrap; opacity: 0.32; filter: blur(0.6px); transition: opacity 0.25s ease, filter 0.25s ease; }
.hx-word.on { opacity: 1; filter: none; }
.hx-in { display: inline-block; animation: blurin 0.9s cubic-bezier(.2,.7,.2,1) both; animation-delay: var(--d, 0s); }
p.hx-in, div.hx-in { display: block; }
div.hx-in { display: flex; }
.hx-chip { font-size: 12px; color: var(--hx-muted); background: rgb(14 14 18 / 0.05); border: 1px solid rgb(14 14 18 / 0.06); padding: 4px 10px; border-radius: 999px; }
@keyframes blurin { from { opacity: 0; filter: blur(10px); transform: translateY(8px); } to { opacity: 1; filter: none; transform: none; } }
.hx-keys { display: flex; align-items: center; justify-content: center; gap: 8px; flex-wrap: wrap; }
.hx-key {
  display: inline-grid;
  place-items: center;
  min-width: 46px;
  height: 46px;
  padding: 0 10px;
  border-radius: 12px;
  font: 600 20px/1 'Inter Tight', system-ui, sans-serif;
  color: var(--hx-ink);
  background: linear-gradient(180deg, #fff 0%, #f1f1f6 100%);
  border: 1px solid rgb(14 14 18 / 0.1);
  box-shadow: 0 4px 0 #d9d9e3, 0 6px 14px rgb(14 14 18 / 0.1), inset 0 1px 0 #fff;
}
.hx-key.wide { font-size: 15px; min-width: 64px; }
.hx-key-x { animation: keypress 2.8s ease-in-out infinite 2s; }
.hx-keys .hx-key:first-child { animation: keypress 2.8s ease-in-out infinite 1.92s; }
@keyframes keypress {
  0%, 12%, 100% { transform: translateY(0); box-shadow: 0 4px 0 #d9d9e3, 0 6px 14px rgb(14 14 18 / 0.1), inset 0 1px 0 #fff; }
  5% { transform: translateY(3px); box-shadow: 0 1px 0 #d9d9e3, 0 2px 6px rgb(14 14 18 / 0.1), inset 0 1px 0 #fff; color: var(--hx-accent); }
}
.hx-whisper { animation: fadein 1.2s ease both 0.6s; }
.hx-shimmer {
  background-image: linear-gradient(90deg, #a5a5b4, var(--hx-accent), #a5a5b4);
  background-size: 200% 100%;
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  animation: shimmer 1.6s linear infinite;
}
.hx-center { position: absolute; left: 0; right: 0; top: calc(20% + 225px); z-index: 10; padding: 0 2rem; text-align: center; }
.swap-enter-active { transition: opacity 0.3s ease, filter 0.3s ease; }
.swap-leave-active { transition: opacity 0.15s ease, filter 0.15s ease; }
.swap-enter-from, .swap-leave-to { opacity: 0; filter: blur(6px); }
.fade-enter-active { transition: opacity 0.6s ease; }
.fade-leave-active { transition: opacity 0.25s ease; position: absolute; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
@keyframes shimmer { to { background-position: -200% 0; } }
@keyframes fadein { from { opacity: 0; } to { opacity: 1; } }
@keyframes pulse { 50% { box-shadow: 0 0 0 8px rgb(91 91 246 / 0.2); } }
</style>
