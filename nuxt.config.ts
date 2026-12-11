export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',
  ssr: false,
  modules: ['@nuxt/ui'],
  css: ['~/assets/css/main.css'],
  devtools: { enabled: false },
  nitro: { preset: 'static' },
  runtimeConfig: {
    public: {
      supabaseUrl: '',
      supabaseKey: '',
    },
  },
  app: {
    head: {
      htmlAttrs: { lang: 'es' },
      title: 'heyxavi: pregunta lo que sea, míralo en 3D',
      meta: [
        { name: 'description', content: 'Pregunta cualquier cosa y te la explico en 3D con voz, en un minuto.' },
        { name: 'theme-color', content: '#0b0d12' },
        { property: 'og:title', content: 'heyxavi: pregunta lo que sea, míralo en 3D' },
        { property: 'og:description', content: 'Pregunta cualquier cosa y te la explico en 3D con voz, en un minuto.' },
      ],
      link: [{ rel: 'icon', type: 'image/svg+xml', href: '/icon.svg' }],
    },
  },
})
