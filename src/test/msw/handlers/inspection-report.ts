import { http, HttpResponse } from 'msw';
import { z } from 'zod';
import type { InspectionReport } from '@/features/inspection-report';
import { supabaseUrl } from '../supabase-url';

const linksRequestSchema = z.object({ paths: z.array(z.string()) });

export function inspectionReportHandler(report: InspectionReport) {
  return http.post(supabaseUrl('/rest/v1/rpc/my_inspection_report'), () =>
    HttpResponse.json(report),
  );
}

export function inspectionReportMissingHandler() {
  return http.post(supabaseUrl('/rest/v1/rpc/my_inspection_report'), () =>
    HttpResponse.json(
      { code: 'P0001', message: 'inspection_not_found', details: null, hint: null },
      { status: 400 },
    ),
  );
}

export function reportFileLinksHandler() {
  return http.post(supabaseUrl('/functions/v1/inspection-file-links'), async ({ request }) => {
    const { paths } = linksRequestSchema.parse(await request.json());
    return HttpResponse.json({
      links: paths.map((path) => ({
        path,
        signedPath: `/storage/v1/object/sign/inspection-media/${path}?token=t`,
      })),
    });
  });
}
