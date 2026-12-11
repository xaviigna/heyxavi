// explain: question -> 3D scene JSON (OpenAI Responses API, strict JSON schema).
// Caches by normalized question in public.explanations so repeats are instant and free.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { SCENE_SCHEMA, SYSTEM_PROMPT, validateScene } from './scene.ts'

const OPENAI_API_KEY = Deno.env.get('OPENAI_API_KEY')
const OPENAI_MODEL = Deno.env.get('OPENAI_MODEL')
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
if (!OPENAI_API_KEY || !OPENAI_MODEL) throw new Error('OPENAI_API_KEY and OPENAI_MODEL secrets are required')

const MAX_NEW_PER_HOUR = 20
const PROMPT_VERSION = 'v2' // bump when the scene prompt changes so old cached scenes are not reused
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const normalize = (q: string) =>
  q.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim()

async function generate(question: string, context: string | null) {
  const input = context ? `${question}\n\nContext (the user tapped a part of a previous scene): ${context}` : question
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: OPENAI_MODEL,
        instructions: SYSTEM_PROMPT,
        input,
        reasoning: { effort: 'minimal' },
        text: { format: { type: 'json_schema', name: 'scene', strict: true, schema: SCENE_SCHEMA } },
      }),
      signal: AbortSignal.timeout(45_000),
    })
    const body = await res.json()
    if (!res.ok) throw new Error(body?.error?.message ?? `OpenAI ${res.status}`)
    const text = body.output?.flatMap((o: { content?: { type: string; text?: string }[] }) => o.content ?? [])
      .find((c: { type: string }) => c.type === 'output_text')?.text
    try {
      const scene = JSON.parse(text)
      const problem = validateScene(scene)
      if (!problem) return scene
      console.warn('invalid scene, retrying:', problem)
    } catch (e) {
      console.warn('unparseable scene, retrying:', (e as Error).message)
    }
  }
  throw new Error('Could not build a valid scene')
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)

  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })
  const jwt = req.headers.get('Authorization')?.replace(/^Bearer /, '')
  const { data: { user } } = jwt ? await admin.auth.getUser(jwt) : { data: { user: null } }
  if (!user) return json({ error: 'Sign-in required' }, 401)

  let payload: { question?: unknown; context?: unknown }
  try { payload = await req.json() } catch { return json({ error: 'Invalid JSON' }, 400) }
  const question = typeof payload.question === 'string' ? payload.question.trim() : ''
  const context = typeof payload.context === 'string' ? payload.context.trim().slice(0, 200) : null
  if (question.length < 3 || question.length > 200) return json({ error: 'Question must be 3-200 characters' }, 400)

  const qNorm = PROMPT_VERSION + ':' + normalize(context ? `${question} | ${context}` : question)

  const { data: cached } = await admin.from('explanations')
    .select('id, question, title, scene, views, created_at').eq('q_norm', qNorm).maybeSingle()
  if (cached) {
    await admin.rpc('bump_views', { p_id: cached.id })
    return json({ ...cached, cached: true })
  }

  const since = new Date(Date.now() - 3600_000).toISOString()
  const { count } = await admin.from('explanations')
    .select('id', { count: 'exact', head: true }).eq('created_by', user.id).gte('created_at', since)
  if ((count ?? 0) >= MAX_NEW_PER_HOUR) return json({ error: 'Too many new questions, try again later' }, 429)

  try {
    const scene = await generate(question, context)
    const { data, error } = await admin.from('explanations')
      .upsert({ question, q_norm: qNorm, title: scene.title, scene, created_by: user.id }, { onConflict: 'q_norm' })
      .select('id, question, title, scene, views, created_at').single()
    if (error) throw error
    return json({ ...data, cached: false })
  } catch (e) {
    console.error('explain failed:', (e as Error).message)
    return json({ error: 'Could not explain that right now' }, 502)
  }
})
