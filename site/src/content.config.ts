import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { docsLoader } from '@astrojs/starlight/loaders';
import { docsSchema } from '@astrojs/starlight/schema';
import { lessonSchema } from './lesson-schema.ts';

// Lesson fields are optional here because the docs collection also holds the
// root page and each curriculum page. Required-ness for lessons is enforced by
// scripts/sync-content.ts, with the same schema, before Astro ever runs.
export const collections = {
  docs: defineCollection({
    loader: docsLoader(),
    // read_minutes is not part of the lesson contract: the sync step works it out.
    schema: docsSchema({ extend: lessonSchema.partial().extend({ read_minutes: z.number().int().optional() }) }),
  }),
};
