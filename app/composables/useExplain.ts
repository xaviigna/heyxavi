import type { Explanation } from '~/utils/scene'

export function useExplain() {
  const { $supabase, $supabaseReady } = useNuxtApp()
  const loading = ref(false)
  const error = ref<string | null>(null)

  async function explain(question: string, context?: string): Promise<Explanation | null> {
    loading.value = true
    error.value = null
    try {
      await $supabaseReady
      const { data, error: err } = await $supabase.functions.invoke<Explanation>('explain', {
        body: { question, context },
      })
      if (err) {
        const body = await (err as { context?: Response }).context?.json?.().catch(() => null)
        throw new Error(body?.error ?? err.message)
      }
      return data
    } catch (e) {
      error.value = (e as Error).message
      return null
    } finally {
      loading.value = false
    }
  }

  async function load(id: string): Promise<Explanation | null> {
    const { data } = await $supabase.from('explanations')
      .select('id, question, title, scene, views, created_at').eq('id', id).maybeSingle()
    return data as Explanation | null
  }

  // One mp3 URL per step, or null when voice is unavailable (UI falls back to captions).
  async function speak(id: string): Promise<string[] | null> {
    await $supabaseReady
    const { data, error: err } = await $supabase.functions.invoke<{ urls: string[] }>('speak', { body: { id } })
    if (err) { console.warn('voice unavailable:', err.message); return null }
    return data?.urls ?? null
  }

  return { explain, load, speak, loading, error }
}

// Latest explanations, kept live with Supabase Realtime.
export function useGallery(limit = 12) {
  const { $supabase } = useNuxtApp()
  const items = ref<Pick<Explanation, 'id' | 'question' | 'title' | 'views' | 'created_at'>[]>([])
  const total = ref(0)

  async function load() {
    const { data, count } = await $supabase.from('explanations')
      .select('id, question, title, views, created_at', { count: 'exact' })
      .order('created_at', { ascending: false }).limit(limit)
    items.value = data ?? []
    total.value = count ?? 0
  }

  onMounted(() => {
    load()
    const channel = $supabase.channel('gallery')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'explanations' }, (p) => {
        const row = p.new as Explanation
        items.value = [row, ...items.value.filter((i) => i.id !== row.id)].slice(0, limit)
        total.value++
      })
      .subscribe()
    onBeforeUnmount(() => { $supabase.removeChannel(channel) })
  })

  return { items, total, reload: load }
}
