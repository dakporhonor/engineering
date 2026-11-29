// @ts-check
import { readFileSync } from 'node:fs';
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';

// Written by scripts/sync-content.ts, which `npm run build` and `npm run dev` run first.
/** @type {{ slug: string; title: string }[]} */
const courses = JSON.parse(readFileSync(new URL('./src/generated/courses.json', import.meta.url), 'utf8'));

export default defineConfig({
  site: 'https://blog.viaroost.com',
  // One course list, at the root.
  redirects: { '/engineering': '/' },
  integrations: [
    starlight({
      title: 'Engineering courses',
      sidebar: courses.map((c) => ({
        label: c.title,
        items: [{ autogenerate: { directory: `engineering/${c.slug}` } }],
      })),
    }),
  ],
});
