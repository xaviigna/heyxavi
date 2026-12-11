// speak: explanation id -> one mp3 per step (Fish Audio TTS), stored in the public `voice` bucket.
// Only narrates text already saved in public.explanations, so it can't be used as a free TTS proxy.
import { createClient } from 'npm:@supabase/supabase-js@2'

const FISH_API_KEY = Deno.env.get('FISH_API_KEY')
const FISH_VOICE_ID = Deno.env.get('FISH_VOICE_ID')
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
if (!FISH_API_KEY || !FISH_VOICE_ID) throw new Error('FISH_API_KEY and FISH_VOICE_ID secrets are required')

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const FISH_CONCURRENCY = 2 // the Fish plan's concurrent-request limit is low; 429 above it

async function tts(text: string, language: string, attempt = 0): Promise<Uint8Array> {
  const res = await fetch('https://api.fish.audio/v1/tts', {
    method: 'POST',
    headers: { Authorization: `Bearer ${FISH_API_KEY}`, 'Content-Type': 'application/json', model: 's2.1-pro' },
    body: JSON.stringify({ text, reference_id: FISH_VOICE_ID, format: 'mp3', mp3_bitrate: 64, latency: 'low', language }),
    signal: AbortSignal.timeout(40_000),
  })
  if (res.status === 429 && attempt < 4) {
    await new Promise((r) => setTimeout(r, 600 * (attempt + 1)))
    return tts(text, language, attempt + 1)
  }
  if (!res.ok) throw new Error(`Fish ${res.status}: ${(await res.text()).slice(0, 200)}`)
  return new Uint8Array(await res.arrayBuffer())
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)

  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })
  const jwt = req.headers.get('Authorization')?.replace(/^Bearer /, '')
  const { data: { user } } = jwt ? await admin.auth.getUser(jwt) : { data: { user: null } }
  if (!user) return json({ error: 'Sign-in required' }, 401)

  let id: unknown
  try { ({ id } = await req.json()) } catch { return json({ error: 'Invalid JSON' }, 400) }
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/.test(id)) return json({ error: 'Bad id' }, 400)

  const { data: row } = await admin.from('explanations').select('id, scene').eq('id', id).maybeSingle()
  if (!row) return json({ error: 'Not found' }, 404)
  const steps: { say: string }[] = row.scene.steps
  const lang = /^[A-Za-z0-9_-]{2,35}$/.test(row.scene.lang ?? '') ? row.scene.lang : 'es'

  const bucket = admin.storage.from('voice')
  const urlFor = (i: number) => bucket.getPublicUrl(`${id}/${i}.mp3`).data.publicUrl

  // Already voiced? (cache)
  const { data: existing } = await bucket.list(id)
  if (existing && existing.length >= steps.length) return json({ urls: steps.map((_, i) => urlFor(i)), cached: true })

  const done = new Set((existing ?? []).map((f) => f.name))
  const voiceStep = async (i: number) => {
    if (done.has(`${i}.mp3`)) return
    const audio = await tts(steps[i]!.say, lang)
    const { error } = await bucket.upload(`${id}/${i}.mp3`, audio, { contentType: 'audio/mpeg', upsert: true, cacheControl: '31536000' })
    if (error) throw error
  }

  try {
    // Step 1 first so playback can start right away; the rest continue in the background.
    await voiceStep(0)
    let next = 1
    const rest = Promise.all(Array.from({ length: FISH_CONCURRENCY }, async () => {
      while (next < steps.length) await voiceStep(next++)
    })).catch((e) => console.error('background voice failed:', (e as Error).message))
    // @ts-ignore EdgeRuntime is provided by Supabase Edge Functions
    EdgeRuntime.waitUntil(rest)
    return json({ urls: steps.map((_, i) => urlFor(i)), cached: false })
  } catch (e) {
    console.error('speak failed:', (e as Error).message)
    return json({ error: 'Voice unavailable right now' }, 502)
  }
})
