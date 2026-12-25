import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { createSql, type Sql } from '../db/sql.ts';
import { WorkerError } from '../lib/errors.ts';
import { createLogger } from '../lib/logger.ts';
import { generateReport } from '../report/generate-report.ts';
import type { ReportSection } from '../report/report-section.ts';
import { refreshReportPdf } from '../report-pdf/render-report-pdf.ts';
import { reportInputSchema, type ReportData } from '../report-pdf/report-data.ts';
import { processReport } from './process-report.ts';
import type { ReportPdfStorage, StoredReportPdfStorage } from './report-pdf-storage.ts';
import { processNextReportPdfVariant } from './report-pdf-variants.ts';
import { claimNextReport, REPORT_QUEUE_CHANNEL, type ReportClaim } from './report-queue.db.ts';

const silentLogger = createLogger('error', () => undefined);

const databaseUrl = process.env.DATABASE_URL;

const OWNER_ID = 'e0000000-0000-4000-8000-0000000000bb';
const PIATA_MARE = { latitude: 45.7983, longitude: 24.152 };

const greenSection: ReportSection = {
  key: 'green',
  build: ({ citySlug }) => Promise.resolve({ city: citySlug }),
};

function recordingStorage() {
  const uploads: { path: string; bytes: number }[] = [];
  const storage: ReportPdfStorage = {
    upload: (path, pdf) => {
      uploads.push({ path, bytes: pdf.length });
      return Promise.resolve();
    },
  };
  return { storage, uploads };
}

type ReportRow = {
  status: string;
  error_code: string | null;
  last_error_code: string | null;
  retry_after: Date | null;
  pdf_path: string | null;
  claim_expires_at: Date | null;
  generation_attempts: number;
  generated_at: Date | null;
  updated_at: Date;
  result: Record<string, unknown>;
};

describe.skipIf(!databaseUrl)('processReport against the local database', () => {
  let sql: Sql;
  let previousReady: string | undefined;
  let hadSibiuCells = false;
  let snapshotId = '';

  async function orderReport(addressText: string): Promise<string> {
    return sql.begin(async (transaction) => {
      await transaction`set local role authenticated`;
      await transaction`
        select set_config(
          'request.jwt.claims',
          ${JSON.stringify({ sub: OWNER_ID, role: 'authenticated', user_roles: ['user'] })},
          true
        )
      `;
      const [row] = await transaction<{ id: string }[]>`
        select public.create_online_report(
          ${addressText}, ${PIATA_MARE.latitude}, ${PIATA_MARE.longitude}
        ) as id
      `;
      return row?.id ?? '';
    });
  }

  async function readReport(reportId: string): Promise<ReportRow | undefined> {
    const [row] = await sql<ReportRow[]>`
      select status, error_code, last_error_code, retry_after, pdf_path, claim_expires_at, generation_attempts,
        generated_at, updated_at, result
      from public.online_reports where id = ${reportId}
    `;
    return row;
  }

  async function claimReport(reportId: string, attempt = 1): Promise<ReportClaim> {
    const claim = await claimNextReport(sql);
    expect(claim).toMatchObject({ reportId, attempt });
    if (!claim) throw new Error('Expected a report claim');
    return claim;
  }

  beforeAll(async () => {
    sql = createSql(databaseUrl ?? '');
    const [ready] = await sql<{ id: string }[]>`
      select id from public.score_snapshots where status = 'ready'
    `;
    previousReady = ready?.id;
    const [cells] = await sql<{ has_cells: boolean }[]>`
      select exists (
        select 1 from private.grid_cells g
        join public.cities c on c.id = g.city_id
        where c.slug = 'sibiu' and g.size_m = 175
      ) as has_cells
    `;
    hadSibiuCells = cells?.has_cells ?? false;

    await sql`insert into auth.users (id, email) values (${OWNER_ID}, 'queue-owner@example.test')`;
    await sql`insert into public.smartcheck_unlimited_accounts (user_id) values (${OWNER_ID})`;
    const [started] = await sql<{ id: string }[]>`
      select private.start_score_snapshot('2026-11-01') as id
    `;
    snapshotId = started?.id ?? '';
    await sql`
      select private.build_grid_cells(c.id, 175), private.seed_cell_scores(${snapshotId}, c.id)
      from public.cities c where c.slug = 'sibiu'
    `;
    await sql`
      update private.cell_scores set categories = '{"green": 70, "noise": 50}'
      where snapshot_id = ${snapshotId}
    `;
    await sql`select private.compute_overall_scores(${snapshotId})`;
    await sql`select private.compute_snapshot_stats(${snapshotId})`;
    await sql`
      update public.score_snapshots
      set status = 'superseded'
      where status = 'ready'
    `;
    await sql`
      update public.score_snapshots
      set status = 'ready', finished_at = now(), source_dates = '{"osm": "2026-10-31"}'
      where id = ${snapshotId}
    `;
  });

  afterAll(async () => {
    await sql`delete from public.online_reports where owner_id = ${OWNER_ID}`;
    await sql`delete from auth.users where id = ${OWNER_ID}`;
    await sql`delete from public.score_snapshots where id = ${snapshotId}`;
    if (!hadSibiuCells) {
      await sql`
        delete from private.grid_cells
        where city_id = (select id from public.cities where slug = 'sibiu')
      `;
    }
    if (previousReady) {
      await sql`update public.score_snapshots set status = 'ready' where id = ${previousReady}`;
    }
    await sql.end({ timeout: 5 });
  });

  it('takes a report ordered through the RPC to ready with its PDF stored and linked', async () => {
    const announced: string[] = [];
    const listener = await sql.listen(REPORT_QUEUE_CHANNEL, (payload) => announced.push(payload));
    const reportId = await orderReport('Piața Mare 1, Sibiu');
    await vi.waitFor(() => {
      expect(announced).toContain(reportId);
    });
    await listener.unlisten();

    const claim = await claimReport(reportId);
    const { storage, uploads } = recordingStorage();
    const renderReport = vi.fn((raw: unknown) => {
      expect(raw).toMatchObject({ address_text: 'Piața Mare 1, Sibiu' });
      return Promise.resolve(Buffer.from('%PDF-1.7 report'));
    });

    await processReport({
      sql,
      ...claim,
      sections: [greenSection],
      renderReport,
      storage,
      logger: silentLogger,
    });

    const expectedPath = `${OWNER_ID}/${reportId}.pdf`;
    expect(uploads).toEqual([{ path: expectedPath, bytes: 15 }]);
    expect(await readReport(reportId)).toMatchObject({
      status: 'ready',
      error_code: null,
      pdf_path: expectedPath,
      claim_expires_at: null,
      generation_attempts: 1,
      result: { green: { city: 'sibiu' } },
    });
    expect(await claimNextReport(sql)).toBeNull();

    const saved = await readReport(reportId);
    expect(await processNextReportPdfVariant(sql, renderReport, storage, silentLogger)).toBe(true);
    expect(renderReport).toHaveBeenLastCalledWith(
      expect.objectContaining({ result: saved?.result }),
      'en',
    );
    expect(uploads).toEqual([
      { path: expectedPath, bytes: 15 },
      { path: `${OWNER_ID}/${reportId}-en.pdf`, bytes: 15 },
    ]);

    await sql`delete from private.online_report_pdf_variants where report_id = ${reportId}`;
    for (const locale of ['ro', 'en'] as const) {
      await sql`select public.request_online_report_pdf_variant(${reportId}, ${locale}, ${OWNER_ID})`;
      expect(await processNextReportPdfVariant(sql, renderReport, storage, silentLogger)).toBe(
        true,
      );
      expect(renderReport).toHaveBeenLastCalledWith(
        expect.objectContaining({ result: saved?.result }),
        locale,
      );
      expect(uploads.at(-1)?.path).toBe(`${OWNER_ID}/${reportId}-${locale}.pdf`);
    }
    expect(await readReport(reportId)).toEqual(saved);
  });

  it('holds the second PDF while reports wait, but never past the limit', async () => {
    const reportId = await orderReport('Piața Mare 3, Sibiu');
    const claim = await claimReport(reportId);
    const { storage } = recordingStorage();
    const renderReport = vi.fn(() => Promise.resolve(Buffer.from('%PDF-1.7 report')));
    await processReport({
      sql,
      ...claim,
      sections: [greenSection],
      renderReport,
      storage,
      logger: silentLogger,
    });
    const processWhileBusy = () =>
      processNextReportPdfVariant(sql, renderReport, storage, silentLogger, true);
    const ageVariant = (minutes: number) => sql`
      with aged as (
        update public.online_reports
        set generated_at = now() - make_interval(mins => ${minutes})
        where id = ${reportId}
        returning id, generated_at
      )
      update private.online_report_pdf_variants v
      set requested_at = aged.generated_at
      from aged
      where v.report_id = aged.id and v.storage_path is null
    `;

    expect(await processWhileBusy()).toBe(false);
    await ageVariant(14);
    expect(await processWhileBusy()).toBe(false);
    await ageVariant(15);
    expect(await processWhileBusy()).toBe(true);

    await sql`delete from private.online_report_pdf_variants where report_id = ${reportId}`;
    await sql`select public.request_online_report_pdf_variant(${reportId}, 'en', ${OWNER_ID})`;
    expect(await processWhileBusy()).toBe(true);
    expect(await processWhileBusy()).toBe(false);
  });

  it.each([
    { queue: 'busy', isBusy: true, olderMinutes: 10 },
    { queue: 'busy', isBusy: true, olderMinutes: 20 },
    { queue: 'free', isBusy: false, olderMinutes: 10 },
  ])(
    'renders a PDF somebody waits for before one $olderMinutes minutes old nobody asked for, with the report queue $queue',
    async ({ isBusy, olderMinutes }) => {
      const { storage, uploads } = recordingStorage();
      const renderReport = vi.fn(() => Promise.resolve(Buffer.from('%PDF-1.7 report')));
      const reportIds: string[] = [];
      for (const [index, address] of ['Strada Unu 1, Sibiu', 'Strada Doi 2, Sibiu'].entries()) {
        const reportId = await orderReport(address);
        const claim = await claimReport(reportId);
        await processReport({
          sql,
          ...claim,
          sections: [greenSection],
          renderReport,
          storage,
          logger: silentLogger,
        });
        await sql`
        with aged as (
          update public.online_reports
          set generated_at = now() - make_interval(mins => ${olderMinutes - index})
          where id = ${reportId}
          returning id, generated_at
        )
        update private.online_report_pdf_variants v
        set requested_at = aged.generated_at
        from aged
        where v.report_id = aged.id and v.storage_path is null
      `;
        reportIds.push(reportId);
      }
      const [olderId, waitedForId] = reportIds;
      const request = () =>
        sql`select public.request_online_report_pdf_variant(${waitedForId ?? ''}, 'en', ${OWNER_ID})`;
      const requestedAt = async () => {
        const [row] = await sql<{ requested_at: Date }[]>`
        select requested_at from private.online_report_pdf_variants
        where report_id = ${waitedForId ?? ''} and locale = 'en'
      `;
        return row?.requested_at.getTime();
      };

      await request();
      const firstRequest = await requestedAt();
      await request();
      expect(await requestedAt()).toBe(firstRequest);

      const processNext = (isReportQueueBusy: boolean) =>
        processNextReportPdfVariant(sql, renderReport, storage, silentLogger, isReportQueueBusy);
      expect(await processNext(isBusy)).toBe(true);
      expect(uploads.at(-1)?.path).toBe(`${OWNER_ID}/${waitedForId ?? ''}-en.pdf`);
      if (olderMinutes < 15) {
        expect(await processNext(true)).toBe(false);
      }
      expect(await processNext(false)).toBe(true);
      expect(uploads.at(-1)?.path).toBe(`${OWNER_ID}/${olderId ?? ''}-en.pdf`);
    },
  );

  it('answers a request at once while that PDF is being rendered', async () => {
    const reportId = await orderReport('Strada Trei 3, Sibiu');
    const claim = await claimReport(reportId);
    const { storage } = recordingStorage();
    await processReport({
      sql,
      ...claim,
      sections: [greenSection],
      renderReport: () => Promise.resolve(Buffer.from('%PDF-1.7 report')),
      storage,
      logger: silentLogger,
    });
    const answers: unknown[] = [];
    const renderWhileAsked = vi.fn(async () => {
      const [row] = await sql<{ answer: unknown }[]>`
        select public.request_online_report_pdf_variant(${reportId}, 'en', ${OWNER_ID}) as answer
      `;
      answers.push(row?.answer);
      return Buffer.from('%PDF-1.7 english');
    });

    expect(await processNextReportPdfVariant(sql, renderWhileAsked, storage, silentLogger)).toBe(
      true,
    );
    expect(answers).toEqual([{ status: 'pending' }]);
    const [row] = await sql<{ answer: { status: string } }[]>`
      select public.request_online_report_pdf_variant(${reportId}, 'en', ${OWNER_ID}) as answer
    `;
    expect(row?.answer.status).toBe('ready');
  });

  it('replaces the PDF from the saved result even when a section has no data', async () => {
    const reportId = await orderReport('Adresă sintetică pentru PDF, Sibiu');
    const claim = await claimReport(reportId);
    const originalPdf = Buffer.from('%PDF-1.7 original');
    const updatedPdf = Buffer.from('%PDF-1.7 updated');
    const storage = {
      upload: vi.fn<ReportPdfStorage['upload']>().mockResolvedValue(undefined),
      replace: vi.fn<StoredReportPdfStorage['replace']>().mockResolvedValue(undefined),
    };
    await processReport({
      sql,
      ...claim,
      sections: [
        { key: 'green', build: () => Promise.resolve({ schema_version: 1, status: 'no_data' }) },
        { key: 'questions', build: () => Promise.resolve({ schema_version: 1, status: 'legacy' }) },
      ],
      renderReport: () => Promise.resolve(originalPdf),
      storage,
      logger: silentLogger,
    });
    const saved = await readReport(reportId);
    const path = `${OWNER_ID}/${reportId}.pdf`;
    expect(saved).toMatchObject({ status: 'ready', pdf_path: path });
    expect(storage.upload).toHaveBeenCalledExactlyOnceWith(path, originalPdf);

    const renderReport = vi.fn<(_: ReportData) => Promise<Buffer>>(() =>
      Promise.resolve(updatedPdf),
    );
    await refreshReportPdf({ sql, reportId, storage, renderReport, logger: silentLogger });

    const summary = reportInputSchema.shape.result.parse(saved?.result);
    const rendered = renderReport.mock.calls[0]?.[0];
    expect(renderReport).toHaveBeenCalledTimes(1);
    expect(rendered?.zone).toEqual(summary.zone);
    expect(rendered?.categories).toEqual(summary.categories);
    expect(rendered?.sections.green).toBeNull();
    expect(storage.replace).toHaveBeenCalledExactlyOnceWith(path, updatedPdf);
    expect(await readReport(reportId)).toEqual(saved);
  });

  it('does not replace an existing PDF when a rendered section of its result is unreadable', async () => {
    const reportId = await orderReport('Adresă sintetică cu date invalide, Sibiu');
    const claim = await claimReport(reportId);
    const { storage: generationStorage } = recordingStorage();
    await processReport({
      sql,
      ...claim,
      sections: [greenSection],
      renderReport: () => Promise.resolve(Buffer.from('%PDF-1.7 old')),
      storage: generationStorage,
      logger: silentLogger,
    });
    const saved = await readReport(reportId);
    const storage = { replace: vi.fn<StoredReportPdfStorage['replace']>() };
    const renderReport = vi.fn(() => Promise.resolve(Buffer.from('%PDF-1.7')));

    await expect(
      refreshReportPdf({ sql, reportId, storage, renderReport, logger: silentLogger }),
    ).rejects.toMatchObject({ code: 'report_sections_invalid' });
    expect(renderReport).not.toHaveBeenCalled();
    expect(storage.replace).not.toHaveBeenCalled();
    expect(await readReport(reportId)).toEqual(saved);
  });

  it('does not render or upload when the report has no stored PDF', async () => {
    const reportId = await orderReport('Adresă sintetică fără PDF, Sibiu');
    await generateReport({ sql, reportId, sections: [greenSection], logger: silentLogger });
    const storage = { replace: vi.fn<StoredReportPdfStorage['replace']>() };
    const renderReport = vi.fn(() => Promise.resolve(Buffer.from('%PDF-1.7')));

    await expect(
      refreshReportPdf({ sql, reportId, storage, renderReport, logger: silentLogger }),
    ).rejects.toMatchObject({ code: 'report_pdf_not_stored' });
    expect(renderReport).not.toHaveBeenCalled();
    expect(storage.replace).not.toHaveBeenCalled();
  });

  it.each([
    { code: 'pdf_render_failed', error: new WorkerError('pdf_render_failed', 'Chromium crashed') },
    { code: 'report_pdf_failed', error: new Error('Unexpected PDF failure') },
  ])('requeues the report after $code and rolls back the result', async ({ code, error }) => {
    const reportId = await orderReport('Piața Mare 2, Sibiu');
    const claim = await claimReport(reportId);
    const { storage, uploads } = recordingStorage();
    const renderReport = vi.fn(() => Promise.reject(error));

    await expect(
      processReport({
        sql,
        ...claim,
        sections: [greenSection],
        renderReport,
        storage,
        logger: silentLogger,
      }),
    ).rejects.toMatchObject({ code, outcome: 'requeued' });

    expect(renderReport).toHaveBeenCalledTimes(2);
    expect(uploads).toEqual([]);
    expect(await readReport(reportId)).toMatchObject({
      status: 'queued',
      error_code: null,
      last_error_code: code,
      claim_expires_at: null,
      pdf_path: null,
      result: {},
    });
    expect(await claimNextReport(sql)).toBeNull();

    await sql`update public.online_reports set retry_after = now() where id = ${reportId}`;
    const retry = await claimReport(reportId, 2);
    await processReport({
      sql,
      ...retry,
      sections: [greenSection],
      renderReport: () => Promise.resolve(Buffer.from('%PDF-1.7')),
      storage,
      logger: silentLogger,
    });
    expect(await readReport(reportId)).toMatchObject({
      status: 'ready',
      last_error_code: null,
      retry_after: null,
      generation_attempts: 2,
    });
  });

  it('requeues an expired PDF attempt and preserves its retry if a legacy worker fails later', async () => {
    const reportId = await orderReport('PDF lease expiry fixture, Sibiu');
    const claim = await claimReport(reportId);
    const { storage, uploads } = recordingStorage();
    let expiresAt: Date | undefined;

    await expect(
      processReport({
        sql,
        ...claim,
        logger: silentLogger,
        storage,
        sections: [
          {
            ...greenSection,
            build: async (context) => {
              const [row] = await sql<{ claim_expires_at: Date }[]>`
                update public.online_reports set claim_expires_at = now() + interval '3 seconds'
                where id = ${reportId}
                returning claim_expires_at
              `;
              expiresAt = row?.claim_expires_at;
              return greenSection.build(context);
            },
          },
        ],
        renderReport: async () => {
          expect(expiresAt).toBeDefined();
          await vi.waitFor(
            async () => {
              const [row] = await sql<{ expired: boolean }[]>`
              select clock_timestamp() >= ${expiresAt ?? null}::timestamptz as expired
            `;
              expect(row?.expired).toBe(true);
            },
            { timeout: 6000, interval: 100 },
          );
          throw new WorkerError('pdf_render_failed', 'Chromium crashed after the lease expired');
        },
      }),
    ).rejects.toMatchObject({ code: 'pdf_render_failed', outcome: 'requeued' });

    expect(await readReport(reportId)).toMatchObject({
      status: 'queued',
      error_code: null,
      last_error_code: 'pdf_render_failed',
      claim_expires_at: null,
      pdf_path: null,
      result: {},
    });
    expect(uploads).toEqual([]);
    await sql`select private.fail_online_report(${reportId}, 'legacy_late_failure')`;
    expect(await readReport(reportId)).toMatchObject({
      status: 'queued',
      error_code: null,
      last_error_code: 'pdf_render_failed',
    });
    expect(await claimNextReport(sql)).toBeNull();
  });

  it('takes back a report whose worker died during generation and finishes it', async () => {
    const reportId = await orderReport('Piața Mare 3, Sibiu');
    const first = await claimReport(reportId);
    await sql`select private.begin_online_report(${reportId}, ${first.claimId})`;
    expect(await claimNextReport(sql)).toBeNull();

    await sql.begin(async (transaction) => {
      await transaction`set local session_replication_role = replica`;
      await transaction`
        update public.online_reports
        set claim_expires_at = now() - interval '1 minute', updated_at = now() - interval '16 minutes'
        where id = ${reportId}
      `;
    });

    const claim = await claimReport(reportId, 2);
    await sql`select private.fail_online_report(${reportId}, 'late_failure', ${first.claimId})`;
    await sql`select private.fail_online_report(${reportId}, 'legacy_late_failure')`;
    expect(await readReport(reportId)).toMatchObject({ status: 'generating', error_code: null });
    const { storage } = recordingStorage();
    await processReport({
      sql,
      ...claim,
      sections: [greenSection],
      renderReport: () => Promise.resolve(Buffer.from('%PDF-1.7')),
      storage,
      logger: silentLogger,
    });

    expect(await readReport(reportId)).toMatchObject({
      status: 'ready',
      pdf_path: `${OWNER_ID}/${reportId}.pdf`,
      generation_attempts: 2,
    });
  });

  it('keeps an active CLI lease and rejects its late completion after the queue takes over', async () => {
    const reportId = await orderReport('CLI recovery fixture, Sibiu');

    await expect(
      generateReport({
        sql,
        reportId,
        logger: silentLogger,
        sections: [
          {
            ...greenSection,
            build: async (context) => {
              await sql.begin(async (transaction) => {
                await transaction`set local session_replication_role = replica`;
                await transaction`
                update public.online_reports set updated_at = now() - interval '20 minutes'
                where id = ${reportId}
              `;
              });
              expect(await claimNextReport(sql)).toBeNull();

              await sql.begin(async (transaction) => {
                await transaction`set local session_replication_role = replica`;
                await transaction`
                update public.online_reports set claim_expires_at = now() - interval '1 minute'
                where id = ${reportId}
              `;
              });
              await claimReport(reportId);
              return greenSection.build(context);
            },
          },
        ],
      }),
    ).rejects.toThrow('report_claim_lost');

    expect(await readReport(reportId)).toMatchObject({
      status: 'generating',
      error_code: null,
      pdf_path: null,
      generation_attempts: 1,
      result: {},
    });
  });
});
