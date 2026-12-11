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
      bodyAttrs: { style: 'background:#fbfbfd' },
      title: 'heyxavi: pregunta lo que sea, míralo en 3D',
      meta: [
        { name: 'description', content: 'Pregunta cualquier cosa y te la explico en 3D con voz, en un minuto.' },
        { name: 'theme-color', content: '#fbfbfd' },
        { property: 'og:title', content: 'heyxavi: pregunta lo que sea, míralo en 3D' },
        { property: 'og:description', content: 'Pregunta cualquier cosa y te la explico en 3D con voz, en un minuto.' },
      ],
      link: [
        { rel: 'icon', type: 'image/svg+xml', href: '/icon.svg' },
        { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
        { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' },
        { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Inter+Tight:wght@400;500;600;700&display=swap' },
      ],
    },
  },
})
