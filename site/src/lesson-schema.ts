// The lesson contract from AGENTS.md § "Frontmatter", defined once.
// The sync script validates every lesson against it, and the docs
// collection extends Starlight's schema with it.
import { z } from 'astro/zod';

export const lessonSchema = z.object({
  id: z.string().regex(/^(\d+\.\d+|C\d+)$/, 'id must look like "2.7", or "C4" for a capstone'),
  title: z.string().min(1),
  part: z.number().int().min(0),
  level: z.enum(['beginner', 'intermediate', 'advanced']),
  prerequisites: z.array(z.string()),
  objectives: z.array(z.string().min(1)).min(1),
  status: z.enum(['draft', 'reviewed']),
  // YAML gives a Date for 2026-11-29; a blank value is null, which must not pass as 1970.
  last_verified: z
    .union([z.date(), z.string().min(1)], { message: 'must be a date, e.g. 2026-11-29' })
    .pipe(z.coerce.date({ message: 'must be a date, e.g. 2026-11-29' })),
});

export type Lesson = z.infer<typeof lessonSchema>;

/**
 * Validate one lesson's frontmatter. Throws an Error whose message starts
 * with the file path and lists every problem found.
 * `knownIds` are the lesson ids listed in the course's CURRICULUM.md.
 */
export function validateLesson(data: unknown, file: string, knownIds: Set<string>): Lesson {
  const problems: string[] = [];
  const raw = (data ?? {}) as Record<string, unknown>;

  // YAML reads `id: 2.7` as a number and `id: 1.10` as 1.1, so catch it
  // before the schema turns it into a less helpful message.
  if (typeof raw.id === 'number') {
    problems.push(`id is a number (${raw.id}); quote the id, e.g. id: "2.7"`);
  }

  const parsed = lessonSchema.safeParse(raw);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      if (issue.path[0] === 'id' && typeof raw.id === 'number') continue;
      const where = issue.path.length ? issue.path.join('.') : '(frontmatter)';
      problems.push(`${where}: ${issue.message}`);
    }
  }

  if (typeof raw.id === 'string' && !knownIds.has(raw.id)) {
    problems.push(`id ${raw.id} is not listed in CURRICULUM.md`);
  }
  if (Array.isArray(raw.prerequisites)) {
    for (const pre of raw.prerequisites) {
      if (!knownIds.has(String(pre))) problems.push(`unknown prerequisite ${pre}`);
    }
  }

  if (problems.length > 0 || !parsed.success) {
    throw new Error(`${file}: invalid lesson frontmatter\n  - ${problems.join('\n  - ')}`);
  }
  return parsed.data;
}
