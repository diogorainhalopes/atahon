import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';

const base = '/atahon';

export default defineConfig({
  site: 'https://diogorainhalopes.github.io',
  base,
  integrations: [mdx()],
  markdown: { shikiConfig: { theme: 'github-dark-default' } },
  // Pages that were merged into others.
  redirects: {
    '/docs/repositories': `${base}/docs/extensions/`,
    '/docs/smart-downloads': `${base}/docs/downloads/`,
    '/docs/compression': `${base}/docs/downloads/`,
  },
});
