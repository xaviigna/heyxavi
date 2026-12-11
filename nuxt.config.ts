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
      htmlAttrs: { lang: 'en' },
      bodyAttrs: { style: 'background:#fbfbfd' },
      title: 'heyxavi: ask anything, see it in 3D',
      meta: [
        { name: 'description', content: 'Ask anything and get it explained as a live 3D model with voice, in a minute.' },
        { name: 'theme-color', content: '#fbfbfd' },
        { property: 'og:title', content: 'heyxavi: ask anything, see it in 3D' },
        { property: 'og:description', content: 'Ask anything and get it explained as a live 3D model with voice, in a minute.' },
      ],
      link: [
        { rel: 'icon', type: 'image/svg+xml', href: '/icon.svg' },
        { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
        { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' },
        { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Gochi+Hand&family=Inter+Tight:wght@400;500;600;700&display=swap' },
      ],
    },
  },
})
