import { z } from 'zod';
import { positionSchema, scoreSchema } from './shared.schemas';

const safetyMomentSchema = z.object({
  score: scoreSchema,
  contributions: z.array(
    z.object({
      type: z.string(),
      points: z.number(),
      count: z.number(),
      nearest_m: z.number().nullable(),
    }),
  ),
  far_types: z.array(z.string()).default([]),
  waterfall: z.array(z.object({ key: z.string(), points: z.number() })).optional(),
});

const safetyBaseSchema = z.object({
  status: z.literal('scored'),
  address: z.object({
    score: scoreSchema,
    start: z.number(),
    day: safetyMomentSchema,
    night: safetyMomentSchema,
  }),
  landmarks: z.array(
    z.object({
      id: z.string(),
      type: z.string(),
      name: z.string().nullable(),
      location: positionSchema,
      distance_m: z.number(),
    }),
  ),
  elements: z
    .object({
      reach_m: z.record(z.string(), z.number()),
      points: z.record(z.string(), z.array(positionSchema)),
      lines: z.record(z.string(), z.array(z.array(positionSchema))),
      areas: z.record(z.string(), z.array(z.array(z.array(positionSchema)))),
    })
    .optional(),
  heat: z
    .object({
      cell_size_m: z.number().positive(),
      cells: z.array(z.tuple([z.number(), z.number(), scoreSchema, scoreSchema])),
    })
    .optional(),
});

export const safetySectionSchema = z.union([
  safetyBaseSchema.extend({
    schema_version: z.literal(2),
    address_day: scoreSchema,
    address_night: scoreSchema,
    scale_adjustment: z.object({ day: z.number(), night: z.number() }).optional(),
  }),
  safetyBaseSchema.extend({
    schema_version: z.literal(1).optional(),
    day: scoreSchema,
    night: scoreSchema,
  }),
]);
