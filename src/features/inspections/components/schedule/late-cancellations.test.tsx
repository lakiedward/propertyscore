import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { CancelledInspection } from '@/features/inspections';
import ro from '@/i18n/locales/ro/inspections.json';
import roCommon from '@/i18n/locales/ro/common.json';
import { signedInAs } from '@/test/factories/auth';
import { buildCancelledInspection } from '@/test/factories/missed-inspection';
import { cancelledInspectionsResponse } from '@/test/msw/handlers/inspections';
import { server } from '@/test/msw/server';
import { supabaseUrl } from '@/test/msw/supabase-url';
import { renderAppRoute } from '@/test/render';

const HOUR_MS = 3_600_000;

const copy = ro.schedule.late;

const CANCELLED_URL = supabaseUrl('/rest/v1/rpc/admin_cancelled_inspections');

function inHours(hours: number) {
  return new Date(Date.now() + hours * HOUR_MS).toISOString();
}

function late(overrides: Partial<CancelledInspection> = {}) {
  return buildCancelledInspection({
    starts_at: inHours(3),
    cancelled_at: inHours(-1),
    cancel_code: 'client_cancelled',
    cancelled_by_name: 'Ion Țurcanu',
    inspector_name: 'Mihai Dobre',
    inspector_phone: '+40722000005',
    ...overrides,
  });
}

function openSchedule(tab = 'calendar') {
  return renderAppRoute(`/admin/appointments?tab=${tab}`, { auth: signedInAs('admin') });
}

describe('LateCancellations', { timeout: 20_000 }, () => {
  it.each(['calendar', 'missed', 'availability'])(
    'shows who to call above the %s tab',
    async (tab) => {
      server.use(cancelledInspectionsResponse([late()]));
      await openSchedule(tab);

      const block = await screen.findByRole('region', { name: new RegExp(copy.title) });
      expect(within(block).getByText(/Strada Memorandului 9/u)).toBeInTheDocument();
      expect(within(block).getByText(/Anulată de client · Ion Țurcanu/u)).toBeInTheDocument();
      expect(within(block).getByText('Inspector: Mihai Dobre')).toBeInTheDocument();
      expect(within(block).getByRole('link', { name: '+40722000005' })).toHaveAttribute(
        'href',
        'tel:+40722000005',
      );
    },
  );

  it('keeps an inspector without a phone and says so', async () => {
    server.use(cancelledInspectionsResponse([late({ inspector_phone: null })]));
    await openSchedule();

    const block = await screen.findByRole('region', { name: new RegExp(copy.title) });
    expect(within(block).getByText(/Mihai Dobre · Fără telefon în cont/u)).toBeInTheDocument();
    expect(within(block).queryByRole('link')).not.toBeInTheDocument();
  });

  it('finds a late visit behind more than one page of cancellations', async () => {
    const others = Array.from({ length: 120 }, () =>
      buildCancelledInspection({ cancelled_at: inHours(-0.5) }),
    );
    server.use(cancelledInspectionsResponse([...others, late()]));
    await openSchedule();

    expect(await screen.findByRole('link', { name: '+40722000005' })).toBeInTheDocument();
  });

  it('shows an error, not a partial list, when a later page fails', async () => {
    const page = Array.from({ length: 100 }, () => ({ ...late(), total_count: 150 }));
    server.use(
      http.post(CANCELLED_URL, async ({ request }) => {
        const { p_offset } = (await request.json()) as { p_offset: number };
        return p_offset === 0 ? HttpResponse.json(page) : HttpResponse.error();
      }),
    );
    const { user } = await openSchedule();

    const block = await screen.findByRole('region', { name: copy.title });
    expect(within(block).getByText(copy.error)).toBeInTheDocument();
    expect(within(block).queryByRole('list')).not.toBeInTheDocument();
    server.use(cancelledInspectionsResponse([late()]));
    await user.click(within(block).getByRole('button', { name: roCommon.actions.retry }));

    expect(await within(block).findByRole('listitem')).toBeInTheDocument();
    expect(within(block).queryByText(copy.error)).not.toBeInTheDocument();
  });

  it('keeps the known visits next to the error when a new read fails', async () => {
    server.use(cancelledInspectionsResponse([late()]));
    const { queryClient } = await openSchedule();
    const block = await screen.findByRole('region', { name: new RegExp(copy.title) });

    server.use(http.post(CANCELLED_URL, () => HttpResponse.error()));
    void queryClient.invalidateQueries({ queryKey: ['inspections'] });

    expect(await within(block).findByText(copy.staleError)).toBeInTheDocument();
    expect(within(block).getByRole('listitem')).toBeInTheDocument();
  });

  it('opens the rest of a long list on a phone', async () => {
    server.use(cancelledInspectionsResponse(Array.from({ length: 5 }, () => late())));
    const { user } = await openSchedule();
    const block = await screen.findByRole('region', { name: new RegExp(copy.title) });

    const rows = within(block).getAllByRole('listitem');
    expect(rows[2]).not.toHaveClass('max-md:hidden');
    expect(rows[3]).toHaveClass('max-md:hidden');
    await user.click(within(block).getByRole('button', { name: 'Arată toate (5)' }));

    expect(rows[3]).not.toHaveClass('max-md:hidden');
    expect(within(block).getByRole('button', { name: copy.showLess })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('shows nothing when no visit was cancelled late', async () => {
    server.use(cancelledInspectionsResponse([buildCancelledInspection()]));
    const { queryClient } = await openSchedule();

    await waitFor(() => {
      expect(
        queryClient.getQueryData(['inspections', 'schedule', 'recently-cancelled']),
      ).toHaveLength(1);
    });
    expect(screen.queryByText(copy.title)).not.toBeInTheDocument();
  });
});
