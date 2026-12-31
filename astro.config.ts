import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://tergeltengis.dev',
  i18n: { locales: ['en', 'mn'], defaultLocale: 'en' },
  // Addresses of the previous site that people may have saved.
  redirects: {
    '/en': '/',
    '/projects': '/#work',
    '/en/projects': '/#work',
    '/mn/projects': '/mn/#work',
    '/about/tergeltengis': '/#about',
    '/en/about/tergeltengis': '/#about',
    '/mn/about/tergeltengis': '/mn/#about',
  },
  devToolbar: { enabled: false },
  // three/webgpu is one large module. It is loaded after first paint, so its size is expected.
  vite: { build: { chunkSizeWarningLimit: 1200 } },
});
