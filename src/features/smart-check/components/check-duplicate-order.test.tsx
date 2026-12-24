import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { toast } from 'sonner';
import { http, HttpResponse } from 'msw';
import { z } from 'zod';
import { Toaster } from '@/components/ui/sonner';
import { translateError } from '@/i18n/error-message';
import ro from '@/i18n/locales/ro/smartCheck.json';
import { AppError } from '@/lib/errors';
import { signedInAs, TEST_USER_ID } from '@/test/factories/auth';
import { buildCheckOrder, buildReportRow } from '@/test/factories/smart-check-report';
import { SEEDED_REPORT } from '@/test/msw/handlers/smart-check';
import { server } from '@/test/msw/server';
import { supabaseUrl } from '@/test/msw/supabase-url';
import { renderAppRoute } from '@/test/render';

vi.mock('@/components/map/map-canvas', () => import('@/test/mocks/map-canvas'));

const bodySchema = z.object({ p_request_id: z.uuid() });

async function openPayment(address: string) {
  server.use(
    http.get(supabaseUrl('/rest/v1/smartcheck_unlimited_accounts'), () =>
      HttpResponse.json([{ user_id: TEST_USER_ID }]),
    ),
  );
  const { latitude, longitude } = buildCheckOrder();
  const { user, router, queryClient } = await renderAppRoute(
    `/check?step=payment&address=${encodeURIComponent(address)}&lat=${String(latitude)}&lng=${String(longitude)}`,
    { auth: signedInAs('user') },
  );
  const button = await screen.findByRole('button', { name: ro.check.payment.generate });
  return { user, router, queryClient, button };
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
