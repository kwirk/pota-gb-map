import { VitePWA } from 'vite-plugin-pwa';

export default {
  base: '/pota-gb-map/',
  build: {
    chunkSizeWarningLimit: 1000,
  },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      pwaAssets: {},
      manifest: {
        name: 'UK Portable Ham Map',
        short_name: 'UK Ham Map',
        description: 'A map for UK based portable amateur radio operators, overlaying award programme references and associated land designations',
        theme_color: '#cbcbcb',
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg}'],
        runtimeCaching: [
          {
            urlPattern: /\/pota-gb-map\/assets\/[^/]+\.json$/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'local',
            },
          },
          {
            urlPattern: /^https:\/\/ukcota\.com\/references\.json$/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'cota',
            },
          },
          {
            urlPattern: /^https:\/\/api.pota.app\/park\/grids\//i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'pota',
            },
          },
          {
            urlPattern: /^https:\/\/cqhota\.app\/api\/v1\/references(?:\?.*)?$/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'hota',
            },
          },
          {
            urlPattern: /^https:\/\/api-db2.sota.org.uk\/api\//i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'sota',
            },
          },
          {
            urlPattern: /^https:\/\/api.wwbota.org\/bunkers\//i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'wwbota',
            },
          },
          {
            urlPattern: /^https:\/\/api-beta.rsgb.online\/locator\//i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'repeaters',
            },
          },
        ],
      },
    }),
  ],
};
