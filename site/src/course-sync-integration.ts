// In `astro dev`, watches the course folders and re-runs the sync whenever a
// CURRICULUM.md or lesson changes, so an edit shows up without a restart.
// Astro then sees the changed files in src/content/docs and reloads the page.
// A broken lesson is reported in the terminal; the last good content stays.
import { watch } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';
import { syncContent } from '../scripts/sync-content.ts';

const IGNORED_TOP = new Set(['site', 'docs', 'node_modules']);

export function courseSync(): AstroIntegration {
  return {
    name: 'course-sync',
    hooks: {
      'astro:server:setup': ({ logger }) => {
        const siteDir = fileURLToPath(new URL('..', import.meta.url));
        const root = join(siteDir, '..');
        const run = () => {
          try {
            const courses = syncContent({
              root,
              outDocs: join(siteDir, 'src', 'content', 'docs'),
              outCourses: join(siteDir, 'src', 'generated', 'courses.json'),
            });
            const n = courses.reduce((sum, c) => sum + c.lessons.length, 0);
            logger.info(`synced ${courses.length} course(s), ${n} lesson(s)`);
          } catch (e) {
            logger.error(`sync failed, keeping the last good content:\n${(e as Error).message}`);
          }
        };

        let timer: NodeJS.Timeout | undefined;
        const watcher = watch(root, { recursive: true }, (_event, file) => {
          if (!file || !file.endsWith('.md')) return;
          const top = relative('.', file).split(sep)[0];
          if (top.startsWith('.') || IGNORED_TOP.has(top)) return;
          // Editors save in bursts; sync once they settle.
          clearTimeout(timer);
          timer = setTimeout(run, 150);
        });
        process.once('exit', () => watcher.close());
        logger.info('watching course folders for changes');
      },
    },
  };
}
