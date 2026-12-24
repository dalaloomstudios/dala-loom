import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://dalaloom.com',
  compressHTML: true,
  build: { format: 'directory' },
  devToolbar: { enabled: false },
});
