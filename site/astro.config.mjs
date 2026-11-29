// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';

export default defineConfig({
  site: 'https://blog.viaroost.com',
  integrations: [
    starlight({
      title: 'Engineering courses',
    }),
  ],
});
