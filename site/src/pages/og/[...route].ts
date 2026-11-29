// One 1200×630 social preview card per page, generated at build time.
// A lesson's card shows its title and "Part N · <course title>" (its description).
import { getCollection } from 'astro:content';
import { OGImageRoute } from 'astro-og-canvas';

const entries = await getCollection('docs');
const pages = Object.fromEntries(entries.map(({ id, data }) => [id || 'index', data]));

export const { getStaticPaths, GET } = await OGImageRoute({
  param: 'route',
  pages,
  getImageOptions: (_path, page: (typeof pages)[string]) => ({
    title: page.title,
    description: page.description ?? 'Engineering courses',
    bgGradient: [[24, 24, 27]],
    border: { color: [99, 102, 241], width: 16, side: 'inline-start' },
    padding: 80,
    font: {
      title: { families: ['Inter'], weight: 'Bold', size: 68, lineHeight: 1.15, color: [250, 250, 250] },
      description: { families: ['Inter'], weight: 'Normal', size: 36, lineHeight: 1.3, color: [161, 161, 170] },
    },
    fonts: ['./src/fonts/inter-400.ttf', './src/fonts/inter-700.ttf'],
    cacheDir: false,
  }),
});
