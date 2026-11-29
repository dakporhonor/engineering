// @ts-check
import { readFileSync } from 'node:fs';
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import rehypeMermaid from 'rehype-mermaid';
import { remarkMermaidPre } from './src/remark-mermaid-pre.ts';
import { courseSync } from './src/course-sync-integration.ts';
import { rehypeDiagramFrame } from './src/rehype-diagram-frame.ts';
import { remarkCodeTabs } from './src/remark-code-tabs.ts';
import { remarkMockInterview } from './src/remark-mock-interview.ts';
import { remarkSlides } from './src/remark-slides.ts';

// Written by scripts/sync-content.ts, which `npm run build` and `npm run dev` run first.
/** @type {{ slug: string; title: string }[]} */
const courses = JSON.parse(readFileSync(new URL('./src/generated/courses.json', import.meta.url), 'utf8'));

export default defineConfig({
  site: 'https://blog.viaroost.com',
  // One course list, at the root.
  redirects: { '/engineering': '/' },
  // Diagrams become inline SVG at build time, so no script is needed to see them.
  markdown: {
    remarkPlugins: [remarkCodeTabs, remarkMockInterview, remarkSlides, remarkMermaidPre],
    rehypePlugins: [[
        rehypeMermaid,
        {
          strategy: 'inline-svg',
          // Tighter than Mermaid's defaults (50, 50, 15) so diagrams fit the column.
          mermaidConfig: { flowchart: { nodeSpacing: 28, rankSpacing: 36, padding: 8 } },
        },
      ], rehypeDiagramFrame],
  },
  integrations: [
    courseSync(),
    starlight({
      title: 'Engineering',
      customCss: ['./src/styles/custom.css'],
      routeMiddleware: './src/route-data.ts',
      components: {
        PageTitle: './src/components/PageTitle.astro',
        PageSidebar: './src/components/PageSidebar.astro',
      },
      sidebar: courses.map((c) => ({
        label: c.title,
        items: [{ autogenerate: { directory: `engineering/${c.slug}` } }],
      })),
    }),
  ],
});
