// Reads a course's CURRICULUM.md: its title and its lesson ids in order.
// CURRICULUM.md is the single source of truth for lesson order.

export function parseCurriculum(markdown: string): { title: string; lessonIds: string[] } {
  const heading = markdown.match(/^# (.+)$/m);
  if (!heading) throw new Error('CURRICULUM.md has no "# " title heading');

  // Lesson rows are table rows whose first cell is an id like 0.1 or 1.10.
  // Capstone rows (C1, C2, …) are not lessons yet and do not match.
  const lessonIds = [...markdown.matchAll(/^\|\s*(\d+\.\d+)\s*\|/gm)].map((m) => m[1]);

  return { title: heading[1].trim(), lessonIds };
}
