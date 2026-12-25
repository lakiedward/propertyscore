import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { toast } from 'sonner';
import { http, HttpResponse } from 'msw';
import { z } from 'zod';
import { Toaster } from '@/components/ui/sonner';
import { translateError } from '@/i18n/error-message';
import ro from '@/i18n/locales/ro/smartCheck.json';
import { AppError } from '@/lib/errors';
import { AuthContext, createAuthState } from '@/features/auth';
import { buildSession, buildUser, signedInAs, TEST_USER_ID } from '@/test/factories/auth';
import { buildCheckOrder, buildReportRow } from '@/test/factories/smart-check-report';
import { SEEDED_REPORT } from '@/test/msw/handlers/smart-check';
import { server } from '@/test/msw/server';
import { supabaseUrl } from '@/test/msw/supabase-url';
import { renderAppRoute } from '@/test/render';

vi.mock('@/components/map/map-canvas', () => import('@/test/mocks/map-canvas'));

const LISTING_ID = 'c1000000-0000-4000-8000-000000000001';

const bodySchema = z.object({ p_request_id: z.uuid() });

async function openPayment(address: string) {
  server.use(
    http.get(supabaseUrl('/rest/v1/smartcheck_unlimited_accounts'), () =>
      HttpResponse.json([{ user_id: TEST_USER_ID }]),
    ),
  );
  const { latitude, longitude } = buildCheckOrder();
  const { user, router, queryClient, rerender } = await renderAppRoute(
    `/check?step=payment&address=${encodeURIComponent(address)}&lat=${String(latitude)}&lng=${String(longitude)}`,
    { auth: signedInAs('user') },
  );
  const button = await screen.findByRole('button', { name: ro.check.payment.generate });
  return { user, router, queryClient, rerender, button };
}

async function openListingReview() {
  const { latitude, longitude } = buildCheckOrder();
  server.use(
    http.get(supabaseUrl('/rest/v1/smartcheck_unlimited_accounts'), () =>
      HttpResponse.json([{ user_id: TEST_USER_ID }]),
    ),
    http.post(supabaseUrl('/rest/v1/rpc/check_online_coverage'), () =>
      HttpResponse.json({ covered: true, reason: null }),
    ),
    http.post(supabaseUrl('/rest/v1/rpc/get_listing_smart_check'), () =>
      HttpResponse.json({
        id: LISTING_ID,
        title: 'Studio',
        street_label: 'Strada Test 12',
        city: 'Timișoara',
        latitude,
        longitude,
        updated_at: '2026-01-01T10:00:00Z',
        has_smart_check: false,
        reports: [],
      }),
    ),
  );
  const { user, router } = await renderAppRoute(`/check?listing=${LISTING_ID}`, {
    auth: signedInAs('user'),
  });
  await user.click(await screen.findByRole('button', { name: ro.listing.confirm }));
  await user.click(await screen.findByRole('button', { name: ro.check.details.skip }));
  const button = await screen.findByRole('button', { name: ro.check.payment.generate });
  return { user, router, button };
}

function recordOrders(answers: (() => Response | Promise<Response>)[]) {
  const requestIds: string[] = [];
  server.use(
    http.post(supabaseUrl('/rest/v1/rpc/create_online_report'), async ({ request }) => {
      requestIds.push(bodySchema.parse(await request.json()).p_request_id);
      return answers[requestIds.length - 1]?.() ?? HttpResponse.json(SEEDED_REPORT.id);
    }),
  );
  return requestIds;
}

function heldAnswer() {
  let answer: () => void = () => undefined;
  const pending = new Promise<Response>((resolve) => {
    answer = () => {
      resolve(HttpResponse.json(SEEDED_REPORT.id));
    };
  });
  return { pending, answer };
}

function serveReport(status: 'generating' | 'failed' | 'ready') {
  server.use(
    http.get(supabaseUrl('/rest/v1/online_reports'), () =>
      HttpResponse.json([{ ...buildReportRow({ status }), id: SEEDED_REPORT.id }]),
    ),
  );
}

describe('ordering a report', () => {
  afterEach(() => {
    toast.dismiss();
  });

  it('tells a buyer who left the step that the order went through', async () => {
    const { pending, answer } = heldAnswer();
    recordOrders([() => pending]);
    render(<Toaster />);
    const { user, router, button } = await openPayment('Strada Plecat 1, Timișoara');

    await user.click(button);
    await user.click(screen.getByRole('button', { name: ro.check.bar.back }));
    await screen.findByRole('button', { name: ro.check.bar.continueTo.payment });
    answer();

    expect(await screen.findByText(ro.check.ordered.message)).toBeVisible();
    await user.click(screen.getByRole('button', { name: ro.check.ordered.action }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/account/reports');
    });
    await waitFor(() => {
      expect(screen.queryByText(ro.check.ordered.message)).not.toBeInTheDocument();
    });
  });

  it.each(['generating', 'failed'] as const)(
    'explains a repeated order on the waiting screen unless it failed (%s)',
    async (status) => {
      const { pending, answer } = heldAnswer();
      const requestIds = recordOrders([() => pending]);
      serveReport(status);
      const { user, queryClient, button } = await openPayment(
        `Strada Repetat ${status}, Timișoara`,
      );

      await user.click(button);
      await waitFor(() => {
        expect(requestIds).toHaveLength(1);
      });
      await user.click(screen.getByRole('button', { name: ro.check.bar.back }));
      await user.click(
        await screen.findByRole('button', { name: ro.check.bar.continueTo.payment }),
      );
      const next = await screen.findByRole('button', { name: ro.check.payment.generate });
      answer();
      await waitFor(() => {
        expect(queryClient.isMutating()).toBe(0);
      });
      await user.click(next);

      if (status === 'failed') {
        expect(await screen.findByText(ro.check.done.failedTitle)).toBeVisible();
        expect(screen.queryByText(ro.check.done.alreadyOrdered)).not.toBeInTheDocument();
      } else {
        expect(await screen.findByText(ro.check.done.alreadyOrdered)).toBeVisible();
      }
    },
  );

  it('tells an owner who left the listing check that the order went through', async () => {
    const { pending, answer } = heldAnswer();
    let requests = 0;
    server.use(
      http.post(supabaseUrl('/rest/v1/rpc/create_listing_online_report'), () => {
        requests += 1;
        return pending;
      }),
    );
    render(<Toaster />);
    const { user, router, button } = await openListingReview();

    await user.click(button);
    await waitFor(() => {
      expect(requests).toBe(1);
    });
    await user.click(screen.getByRole('link', { name: ro.listing.back }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/account/listings');
      expect(screen.queryByRole('link', { name: ro.listing.back })).not.toBeInTheDocument();
    });
    answer();

    expect(await screen.findByText(ro.check.ordered.message)).toBeVisible();
  }, 20_000);

  it('keeps quiet about the order of another account', async () => {
    const { pending, answer } = heldAnswer();
    const requestIds = recordOrders([() => pending]);
    render(<Toaster />);
    const { user, router, queryClient, rerender, button } = await openPayment(
      'Strada Alt Cont 1, Timișoara',
    );

    await user.click(button);
    await waitFor(() => {
      expect(requestIds).toHaveLength(1);
    });
    const otherAccount = createAuthState(
      buildSession({ user: buildUser({ id: 'a0000000-0000-4000-8000-000000000002' }) }),
      ['user'],
    );
    rerender(
      <QueryClientProvider client={queryClient}>
        <AuthContext value={otherAccount}>
          <RouterProvider router={router} />
        </AuthContext>
      </QueryClientProvider>,
    );
    answer();
    await waitFor(() => {
      expect(queryClient.isMutating()).toBe(0);
    });

    expect(router.state.location.href).not.toContain(SEEDED_REPORT.id);
    expect(screen.queryByText(ro.check.ordered.message)).not.toBeInTheDocument();
  });

  it('sends one order for two clicks without a pause', async () => {
    const requestIds = recordOrders([]);
    const { router, button } = await openPayment('Strada Dublu Clic 1, Timișoara');

    fireEvent.click(button);
    fireEvent.click(button);

    await waitFor(() => {
      expect(router.state.location.href).toContain(SEEDED_REPORT.id);
    });
    expect(requestIds).toHaveLength(1);
  });

  it('repeats the same order after a network error', async () => {
    const requestIds = recordOrders([() => HttpResponse.error()]);
    const { user, router, button } = await openPayment('Strada Fără Rețea 1, Timișoara');

    await user.click(button);
    expect(await screen.findByText(translateError(new AppError('network', '')))).toBeVisible();
    await user.click(screen.getByRole('button', { name: ro.check.payment.generate }));

    await waitFor(() => {
      expect(router.state.location.href).toContain(SEEDED_REPORT.id);
    });
    expect(requestIds).toHaveLength(2);
    expect(requestIds[1]).toBe(requestIds[0]);
  });

  it('repeats the same order when the buyer left before its answer came', async () => {
    let answer: (response: Response) => void = () => undefined;
    const pending = new Promise<Response>((resolve) => {
      answer = resolve;
    });
    const requestIds = recordOrders([() => pending]);
    const { user, router, queryClient, button } = await openPayment('Strada Înapoi 1, Timișoara');

    await user.click(button);
    await waitFor(() => {
      expect(requestIds).toHaveLength(1);
    });
    await user.click(screen.getByRole('button', { name: ro.check.bar.back }));
    await user.click(await screen.findByRole('button', { name: ro.check.bar.continueTo.payment }));
    const next = await screen.findByRole('button', { name: ro.check.payment.generate });
    answer(HttpResponse.json(SEEDED_REPORT.id));
    await waitFor(() => {
      expect(queryClient.isMutating()).toBe(0);
    });
    expect(router.state.location.href).not.toContain(SEEDED_REPORT.id);
    await user.click(next);

    await waitFor(() => {
      expect(router.state.location.href).toContain(SEEDED_REPORT.id);
    });
    expect(requestIds).toHaveLength(2);
    expect(requestIds[1]).toBe(requestIds[0]);
  });
});
