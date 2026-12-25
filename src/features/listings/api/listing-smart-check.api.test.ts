import { http, HttpResponse } from 'msw';
import { postgrestErrorResponse } from '@/test/msw/postgrest-error';
import { server } from '@/test/msw/server';
import { supabaseUrl } from '@/test/msw/supabase-url';
import {
  createListingOnlineReport,
  getListingSmartCheck,
  setListingSmartCheck,
} from './listing-smart-check.api';

const id = 'b0000000-0000-4000-8000-000000000001';
const updatedAt = '2026-12-17T10:45:58.108728+00:00';
const reportId = 'facde000-0000-4000-8000-000000000001';

const requestId = 'f1000000-0000-4000-8000-000000000001';

describe('owner listing Smart Check', () => {
  it('sends only the confirmed version and declared details even when the caller provides a location', async () => {
    const order = {
      locale: 'en',
      rooms: 2,
      elevator: 'no',
      latitude: 0,
      longitude: 0,
      address: 'ignored',
    } as const;
    let body: unknown;
    server.use(
      http.post(supabaseUrl('/rest/v1/rpc/create_listing_online_report'), async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(reportId);
      }),
    );
    expect(await createListingOnlineReport(id, updatedAt, order, requestId)).toBe(reportId);
    expect(body).toEqual({
      p_listing_id: id,
      p_listing_updated_at: updatedAt,
      p_locale: 'en',
      p_declared_rooms: 2,
      p_declared_has_elevator: false,
      p_request_id: requestId,
    });
  });

  it('withdraws without sending the report or a version', async () => {
    const bodies: unknown[] = [];
    server.use(
      http.post(supabaseUrl('/rest/v1/rpc/set_listing_smart_check'), async ({ request }) => {
        bodies.push(await request.json());
        return new HttpResponse(null, { status: 204 });
      }),
    );
    await setListingSmartCheck(id, { reportId, updatedAt });
    await setListingSmartCheck(id, null);
    expect(bodies).toEqual([
      {
        p_listing_id: id,
        p_publish_existence: true,
        p_listing_updated_at: updatedAt,
        p_report_id: reportId,
      },
      { p_listing_id: id, p_publish_existence: false },
    ]);
  });

  it('distinguishes a stale confirmation from an inaccessible listing', async () => {
    server.use(
      http.post(supabaseUrl('/rest/v1/rpc/get_listing_smart_check'), () =>
        postgrestErrorResponse('42501', 'listing_unavailable', 403),
      ),
      http.post(supabaseUrl('/rest/v1/rpc/set_listing_smart_check'), () =>
        postgrestErrorResponse('42501', 'confirmation_unavailable', 403),
      ),
      http.post(supabaseUrl('/rest/v1/rpc/create_listing_online_report'), () =>
        postgrestErrorResponse('P0001', 'listing_changed', 400),
      ),
    );
    await expect(getListingSmartCheck(id)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(setListingSmartCheck(id, { reportId, updatedAt })).rejects.toMatchObject({
      code: 'conflict',
    });
    await expect(
      createListingOnlineReport(id, updatedAt, { locale: 'en' }, requestId),
    ).rejects.toMatchObject({
      code: 'conflict',
    });
  });
});
