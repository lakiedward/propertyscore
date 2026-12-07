import { z } from 'zod';

import type { JsonObject, Sql, SqlTransaction } from '../db/sql.ts';
import { errorCode } from '../lib/errors.ts';
import type { Logger } from '../lib/logger.ts';
import type { ValhallaClient } from '../routing/valhalla.ts';
import { CATEGORY_KEYS, type CategoryKey } from '../scoring/categories.ts';
import type { EarthquakeCatalog } from '../scoring/seismic/earthquake-catalog.ts';
import {
  interpolateAddressCategories,
  overallScore,
  type AddressScores,
} from './address-scores.ts';
import { beginReport, completeReport, failReport, type StartedReport } from './report.db.ts';
import { reportStageError } from './report-errors.ts';
import type { ReportSection, ReportSectionContext } from './report-section.ts';

const CODES_THAT_KEEP_THE_REPORT = new Set(['report_already_ready', 'report_in_progress']);
const DATABASE_FAILURE_CODE = 'report_database_failed';

type ReportDelivery = (transaction: SqlTransaction, reportId: string) => Promise<void>;

export type GenerateReportOptions = {
  sql: Sql;
  reportId: string;
  sections: readonly ReportSection[];
  logger: Logger;
  router?: ValhallaClient | null;
  earthquakes?: EarthquakeCatalog | null;
  deliver?: ReportDelivery;
};

const weightsSchema = z.record(z.string(), z.number());

function categoryKey(key: string): CategoryKey | null {
  return CATEGORY_KEYS.find((candidate) => candidate === key) ?? null;
}

function readsSnapshotRegisters(section: ReportSection): boolean {
  return section.key === 'industry' || section.key === 'education';
}

type BuiltSection = {
  payload: JsonObject;
  score: number | null;
};

async function buildSection(
  section: ReportSection,
  context: ReportSectionContext,
): Promise<BuiltSection | null> {
  try {
    const payload = await section.build(context);
    if (payload === null) return null;
    return { payload, score: section.addressScore?.(payload) ?? null };
  } catch (error) {
    throw reportStageError(error, `report_section_${section.key}_failed`);
  }
}

async function addressScores(
  sql: Sql,
  started: StartedReport,
  exact: ReadonlyMap<CategoryKey, number>,
): Promise<AddressScores> {
  const categories = await interpolateAddressCategories(sql, started);
  for (const [key, score] of exact) categories[key] = score;
  return { overall: overallScore(categories, weightsSchema.parse(started.weights)), categories };
}

export async function generateReport(options: GenerateReportOptions): Promise<void> {
  const { sql, reportId, logger } = options;
  try {
    const started = await beginReport(sql, reportId);
    const built: JsonObject = {};
    const exact = new Map<CategoryKey, number>();
    const context = {
      ...started,
      reportId,
      sql,
      logger,
      router: options.router ?? null,
      earthquakes: options.earthquakes ?? null,
    };
    let registerSections: Map<ReportSection, BuiltSection | null> | undefined;
    for (const section of options.sections) {
      if (readsSnapshotRegisters(section) && registerSections === undefined) {
        registerSections = await sql.begin(
          'isolation level repeatable read read only',
          async (registrySql) => {
            const prepared = new Map<ReportSection, BuiltSection | null>();
            for (const registerSection of options.sections.filter(readsSnapshotRegisters)) {
              prepared.set(
                registerSection,
                await buildSection(registerSection, { ...context, registrySql }),
              );
            }
            return prepared;
          },
        );
      }
      const result = readsSnapshotRegisters(section)
        ? (registerSections?.get(section) ?? null)
        : await buildSection(section, context);
      if (result === null) continue;
      built[section.key] = result.payload;
      const key = categoryKey(section.key);
      if (result.score !== null && key !== null) exact.set(key, result.score);
    }
    const scores = await addressScores(sql, started, exact);
    const { deliver } = options;
    if (deliver) {
      await sql.begin(async (transaction) => {
        await completeReport(transaction, reportId, started, built, scores);
        await deliver(transaction, reportId);
      });
    } else {
      await completeReport(sql, reportId, started, built, scores);
    }
    logger.info('report ready', {
      report_id: reportId,
      snapshot_id: started.snapshotId,
      sections: Object.keys(built).join(','),
    });
  } catch (error) {
    const failure = reportStageError(error, DATABASE_FAILURE_CODE);
    const code = errorCode(failure);
    if (!CODES_THAT_KEEP_THE_REPORT.has(code)) {
      try {
        await failReport(sql, reportId, code);
      } catch (writeError) {
        throw reportStageError(writeError, DATABASE_FAILURE_CODE);
      }
    }
    throw failure;
  }
}
