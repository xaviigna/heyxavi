import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// One browser client; every visitor gets an anonymous session so the
// `explain` function can rate-limit per user without a sign-up.
export default defineNuxtPlugin(() => {
  const { supabaseUrl, supabaseKey } = useRuntimeConfig().public
  if (!supabaseUrl || !supabaseKey) throw new Error('NUXT_PUBLIC_SUPABASE_URL and NUXT_PUBLIC_SUPABASE_KEY must be set at build time')
  const supabase: SupabaseClient = createClient(supabaseUrl, supabaseKey)

  const ready = (async () => {
    const { data } = await supabase.auth.getSession()
    if (!data.session) {
      const { error } = await supabase.auth.signInAnonymously()
      if (error) console.error('anonymous sign-in failed:', error.message)
    }
  })()

  return { provide: { supabase, supabaseReady: ready } }
})
