import { z } from 'zod';

import { type Sql, withLongStatements } from '../db/sql.ts';
import { CATEGORY_KEYS, type CategoryKey } from './categories.ts';

const anchor = z.number().gt(0).lt(100);

const stretchSchema = z.object({ full_at: anchor });

const neutralStretchSchema = z
  .object({ neutral: z.number().min(0).lt(100), full_at: anchor })
  .refine((rule) => rule.full_at > rule.neutral, 'full_at must be above neutral');

/**
 * National scale (recalibration D): each listed category is stretched so that its fixed anchor becomes 100.
 * The anchors live in the formula params, so the scale does not move from one snapshot to the next.
 */
export const calibrationSchema = z
  .object({
    safety: neutralStretchSchema,
    accessibility: stretchSchema,
    fifteen_minute: stretchSchema,
    green: stretchSchema,
    noise: stretchSchema,
    air: stretchSchema,
    health: stretchSchema,
  })
  .partial();

export type Calibration = z.infer<typeof calibrationSchema>;

type Rule = { full_at: number; neutral?: number };

function ruleFor(calibration: Calibration | null, category: CategoryKey): Rule | undefined {
  if (!calibration) return undefined;
  const rules: Partial<Record<CategoryKey, Rule>> = calibration;
  return rules[category];
}

export function parseCalibration(params: unknown): Calibration | null {
  const value = z.object({ calibration: z.unknown().optional() }).safeParse(params);
  if (!value.success || value.data.calibration === undefined) return null;
  return calibrationSchema.parse(value.data.calibration);
}

/**
 * The calibrated category score, 0–100. Without a rule for the category the score stays as it is.
 * Safety stretches only what lies above its neutral start: below it the score does not change.
 */
export function calibrate(
  category: CategoryKey,
  score: number | null,
  calibration: Calibration | null,
): number | null {
  if (score === null) return null;
  const rule = ruleFor(calibration, category);
  if (!rule) return score;
  const neutral = rule.neutral ?? 0;
  if (score <= neutral) return Math.max(0, score);
  const stretched = neutral + ((score - neutral) * (100 - neutral)) / (rule.full_at - neutral);
  return Math.min(100, Math.max(0, Math.round(stretched)));
}

const BATCH = 2000;

const cellSchema = z.object({
  cell_id: z.string(),
  categories: z.record(z.string(), z.unknown()),
  raw: z.record(z.string(), z.unknown()).nullable(),
});

/**
 * Applies the calibration to every scored category of the snapshot's cells, after all modules ran and
 * before the overall score and the city figures. The raw score stays in inputs.calibration for audit,
 * and a second run starts again from it, so a resumed snapshot is never stretched twice.
 */
export async function calibrateCellScores(
  sql: Sql,
  snapshotId: string,
  calibration: Calibration,
): Promise<number> {
  const keys = CATEGORY_KEYS.filter((key) => ruleFor(calibration, key) !== undefined);
  if (keys.length === 0) return 0;
  return withLongStatements(sql, async (transaction) => {
    const cells = z.array(cellSchema).parse(
      await transaction`
        select cell_id, categories, inputs -> 'calibration' as raw
        from private.cell_scores where snapshot_id = ${snapshotId}
      `,
    );
    let changed = 0;
    for (let start = 0; start < cells.length; start += BATCH) {
      const batch = cells.slice(start, start + BATCH).flatMap((cell) => {
        const scores: Record<string, number> = {};
        const raw: Record<string, number> = {};
        for (const key of keys) {
          const value = cell.raw?.[key] ?? cell.categories[key];
          if (typeof value !== 'number') continue;
          const calibrated = calibrate(key, value, calibration);
          if (calibrated === null) continue;
          scores[key] = calibrated;
          raw[key] = value;
        }
        return Object.keys(scores).length === 0 ? [] : [{ cell_id: cell.cell_id, scores, raw }];
      });
      if (batch.length === 0) continue;
      const result = await transaction`
        update private.cell_scores as cs
        set
          categories = cs.categories || batch.scores,
          inputs = cs.inputs || jsonb_build_object(
            'calibration', coalesce(cs.inputs -> 'calibration', '{}'::jsonb) || batch.raw
          )
        from jsonb_to_recordset(${transaction.json(batch)}::jsonb)
          as batch (cell_id uuid, scores jsonb, raw jsonb)
        where cs.snapshot_id = ${snapshotId} and cs.cell_id = batch.cell_id
      `;
      changed += result.count;
    }
    return changed;
  });
}
