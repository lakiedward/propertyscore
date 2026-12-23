import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { HistoryItem } from '@/features/field-inspection';
import ro from '@/i18n/locales/ro/fieldInspection.json';
import { signedInAs } from '@/test/factories/auth';
import { server } from '@/test/msw/server';
import { supabaseUrl } from '@/test/msw/supabase-url';
import { renderAppRoute } from '@/test/render';

function historyRow(index: number, total: number, overrides: Partial<HistoryItem> = {}) {
  return {
    id: `d3000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    number: 1000 + index,
    city_name: 'Timișoara',
    starts_at: '2026-11-14T07:30:00.000Z',
    submitted_at: '2026-11-15T09:00:00.000Z',
    review_status: 'submitted',
    total_count: total,
    ...overrides,
  };
}

function serveHistory(rows: readonly object[]) {
  server.use(
    http.post(supabaseUrl('/rest/v1/rpc/inspector_history'), async ({ request }) => {
      const body: unknown = await request.json();
      const offset = Number(Reflect.get(Object(body), 'p_offset'));
      const limit = Number(Reflect.get(Object(body), 'p_limit'));
      return HttpResponse.json(rows.slice(offset, offset + limit));
    }),
  );
}

describe('InspectorHistoryPage', { timeout: 20_000 }, () => {
  it('lists the sent inspections with their state and opens the file', async () => {
    const approved = historyRow(1, 1, { review_status: 'approved' });
    serveHistory([approved]);
    await renderAppRoute('/field/history', { auth: signedInAs('inspector') });

    const list = await screen.findByRole('list', { name: ro.history.label });
    const link = within(list).getByRole('link');
    expect(link).toHaveAttribute('href', `/field/inspections/${approved.id}`);
    expect(link).toHaveTextContent('#1001 · Timișoara');
    expect(link).toHaveTextContent(ro.history.status.approved);
  });

  it('loads the next page on request', async () => {
    serveHistory(Array.from({ length: 25 }, (_, index) => historyRow(index + 1, 25)));
    const { user } = await renderAppRoute('/field/history', { auth: signedInAs('inspector') });

    const list = await screen.findByRole('list', { name: ro.history.label });
    expect(within(list).queryByText(/#1025/u)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: ro.history.more }));
    expect(await within(list).findByText(/#1025/u)).toBeInTheDocument();
    expect(within(list).getAllByRole('link')).toHaveLength(25);
    expect(screen.queryByRole('button', { name: ro.history.more })).not.toBeInTheDocument();
  });

  it('says when nothing was sent yet', async () => {
    serveHistory([]);
    await renderAppRoute('/field/history', { auth: signedInAs('inspector') });

    expect(await screen.findByText(ro.history.emptyTitle)).toBeInTheDocument();
  });
});
