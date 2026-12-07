// Copies every course folder into the site's content folder, enforcing the
// lesson contract on the way. A course is any top-level folder holding a
// CURRICULUM.md; adding a course never needs a change to site code.
//
// Usage: node scripts/sync-content.ts [--root ..]

import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse, stringify } from 'yaml';
import { parseCurriculum } from '../src/curriculum.ts';
import { validateLesson } from '../src/lesson-schema.ts';

export type Course = { slug: string; title: string; lessons: { id: string; slug: string }[]; listed: number };

const SKIP = new Set(['site', 'docs', 'node_modules']);
const DRAFT_BANNER =
  'Draft — this lesson has not been reviewed yet. Its facts are sourced, but read it with a critical eye.';
const COURSE_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const LESSON_FILE = /^(\d+\.\d+|C\d+)-([a-z0-9]+(?:-[a-z0-9]+)*)\.md$/;

function splitFrontmatter(text: string, file: string): { data: Record<string, unknown>; body: string } {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return { data: {}, body: text };
  try {
    return { data: (parse(m[1]) ?? {}) as Record<string, unknown>, body: m[2] };
  } catch (e) {
    throw new Error(`${file}: frontmatter is not valid YAML\n  - ${(e as Error).message}`);
  }
}

function withFrontmatter(data: Record<string, unknown>, body: string): string {
  return `---\n${stringify(data)}---\n${body}`;
}

// Reading time from the prose: code and diagram blocks, HTML tags and Markdown
// marks are left out; 200 words a minute suits careful technical reading.
const WORDS_PER_MINUTE = 200;
function readMinutes(body: string): number {
  const prose = body
    .replace(/^```[\s\S]*?^```$/gm, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#*_`|>:\-\[\]()]/g, ' ');
  const words = prose.split(/\s+/).filter((w) => /\w/.test(w)).length;
  return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
}

// The lesson's Key terms box, as a list the right sidebar can show. The box
// stays in the text too, for screens too narrow for a right sidebar.
// Each line is `- **Term** — definition.`
function keyTerms(body: string): { term: string; definition: string }[] {
  const box = body.match(/^:::note\[Key terms\]\n([\s\S]*?)^:::$/m);
  if (!box) return [];
  const terms: { term: string; definition: string }[] = [];
  for (const line of box[1].split('\n')) {
    const m = line.match(/^- \*\*(.+?)\*\*\s+—\s+(.+)$/);
    if (m) terms.push({ term: m[1], definition: m[2] });
  }
  return terms;
}

function discoverCourses(root: string): string[] {
  return readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('.') && !SKIP.has(d.name))
    .filter((d) => existsSync(join(root, d.name, 'CURRICULUM.md')))
    .map((d) => {
      // The folder name is the URL, so it must already be URL-safe.
      if (!COURSE_SLUG.test(d.name)) {
        throw new Error(`${d.name}/: course folders are named in lowercase-kebab, e.g. system-design — rename the folder`);
      }
      return d.name;
    })
    .sort();
}

function syncCourse(root: string, slug: string, outDir: string): Course {
  const curriculumFile = join(root, slug, 'CURRICULUM.md');
  const curriculumText = readFileSync(curriculumFile, 'utf8');
  const { title, lessonIds } = parseCurriculum(curriculumText);
  const known = new Set(lessonIds);

  mkdirSync(outDir, { recursive: true });
  // CURRICULUM.md becomes the course landing page; Starlight prints the title itself.
  const curriculumBody = curriculumText.replace(/^# .+\r?\n/m, '');
  writeFileSync(
    join(outDir, 'index.md'),
    withFrontmatter({ title, sidebar: { label: 'Curriculum', order: 0 } }, curriculumBody),
  );

  // Lessons and capstones share the contract's frontmatter and one id space.
  const files = ['lessons', 'capstones'].flatMap((dir) => {
    const path = join(root, slug, dir);
    return existsSync(path)
      ? readdirSync(path).filter((f) => f.endsWith('.md')).sort().map((name) => ({ dir, name }))
      : [];
  });
  const seenIds = new Map<string, string>();
  // `index` is the curriculum page's slug, so no lesson may take it.
  const seenSlugs = new Map<string, string>([['index', `${slug}/CURRICULUM.md`]]);
  const lessons: { id: string; slug: string; order: number }[] = [];

  for (const { dir, name } of files) {
    const file = join(slug, dir, name);
    const m = name.match(LESSON_FILE);
    if (!m) throw new Error(`${file}: lesson files are named <id>-<slug>.md, e.g. 2.7-concurrency-control.md or C4-booking-system.md`);
    const [, fileId, lessonSlug] = m;

    const { data, body } = splitFrontmatter(readFileSync(join(root, slug, dir, name), 'utf8'), file);
    const lesson = validateLesson(data, file, known);
    if (lesson.id !== fileId) throw new Error(`${file}: frontmatter id ${lesson.id} does not match the file name id ${fileId}`);
    if (seenIds.has(lesson.id)) throw new Error(`${file}: id ${lesson.id} is also used by ${seenIds.get(lesson.id)}`);
    if (seenSlugs.has(lessonSlug)) throw new Error(`${file}: slug ${lessonSlug} is also used by ${seenSlugs.get(lessonSlug)}`);
    seenIds.set(lesson.id, file);
    seenSlugs.set(lessonSlug, file);

    const order = lessonIds.indexOf(lesson.id) + 1;
    const out: Record<string, unknown> = {
      ...data,
      description: data.description ?? `Part ${lesson.part} · ${title}`,
      sidebar: { label: `${lesson.id} ${lesson.title}`, order },
      read_minutes: readMinutes(body),
      key_terms: keyTerms(body),
    };
    // A draft is readable but marked as unreviewed, and kept out of search
    // engines. Setting status: reviewed removes both.
    if (lesson.status === 'draft') {
      out.banner = { content: DRAFT_BANNER };
      out.head = [...((data.head as unknown[]) ?? []), { tag: 'meta', attrs: { name: 'robots', content: 'noindex' } }];
    }
    writeFileSync(join(outDir, `${lessonSlug}.md`), withFrontmatter(out, body));
    lessons.push({ id: lesson.id, slug: lessonSlug, order });
  }

  lessons.sort((a, b) => a.order - b.order);
  return { slug, title, lessons: lessons.map(({ id, slug }) => ({ id, slug })), listed: lessonIds.length };
}

function rootPage(courses: Course[]): string {
  const items = courses.map((c) => {
    const count = `${c.lessons.length} of ${c.listed} lessons published`;
    return `- [${c.title}](/engineering/${c.slug}/) — ${count}`;
  });
  const body = courses.length ? items.join('\n') : 'No courses yet.';
  return withFrontmatter(
    { title: 'Courses', description: 'Self-paced engineering courses, written from first principles.' },
    `\nSelf-paced engineering courses. Each one starts from what breaks, then derives the fix.\n\n${body}\n`,
  );
}

export function syncContent(opts: { root: string; outDocs: string; outCourses: string }): Course[] {
  const root = resolve(opts.root);
  const outDocs = resolve(opts.outDocs);
  // Guard the wipe below: only ever delete the generated content folder.
  if (!outDocs.endsWith(join('src', 'content', 'docs'))) {
    throw new Error(`refusing to wipe ${outDocs}: outDocs must end with src/content/docs`);
  }

  // Write into a staging folder and swap it in only when every lesson passed,
  // so a broken lesson never leaves a half-written site behind.
  const staging = `${outDocs}.staging`;
  rmSync(staging, { recursive: true, force: true });
  try {
    const courses = discoverCourses(root).map((slug) => syncCourse(root, slug, join(staging, 'engineering', slug)));
    writeFileSync(join(staging, 'index.md'), rootPage(courses));
    rmSync(outDocs, { recursive: true, force: true });
    renameSync(staging, outDocs);
    writeCourses(opts.outCourses, courses);
    return courses;
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

function writeCourses(path: string, courses: Course[]): void {
  mkdirSync(dirname(resolve(path)), { recursive: true });
  writeFileSync(resolve(path), JSON.stringify(courses, null, 2) + '\n');
}

// CLI
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const siteDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const rootArg = process.argv.indexOf('--root');
  const root = rootArg > -1 ? process.argv[rootArg + 1] : join(siteDir, '..');
  try {
    const courses = syncContent({
      root,
      outDocs: join(siteDir, 'src', 'content', 'docs'),
      outCourses: join(siteDir, 'src', 'generated', 'courses.json'),
    });
    const n = courses.reduce((sum, c) => sum + c.lessons.length, 0);
    console.log(`sync: ${courses.length} course(s), ${n} lesson(s) from ${basename(resolve(root))}/`);
  } catch (e) {
    console.error(`sync failed: ${(e as Error).message}`);
    process.exit(1);
  }
}
