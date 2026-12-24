import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { toast } from 'sonner';
import type { MyInspection } from '@/features/inspections';
import roCommon from '@/i18n/locales/ro/common.json';
import ro from '@/i18n/locales/ro/inspections.json';
import { bucharestDaysFromToday } from '@/test/bucharest-date';
import { signedInAs } from '@/test/factories/auth';
import { buildMyInspection } from '@/test/factories/my-inspection';
import { myInspectionsResponse, slotsResponse } from '@/test/msw/handlers/inspections';
import { postgrestErrorResponse } from '@/test/msw/postgrest-error';
import { server } from '@/test/msw/server';
import { supabaseUrl } from '@/test/msw/supabase-url';
import { renderAppRoute } from '@/test/render';

const UPCOMING = buildMyInspection({ address_text: 'Str. Paris 3, ap. 9' });
const DONE = buildMyInspection({
  address_text: 'Calea Aradului 52',
  status: 'completed',
  starts_at: '2026-10-01T08:00:00.000Z',
  ends_at: '2026-10-01T10:00:00.000Z',
  inspector_name: 'Mihai Dobre',
});

function freeSlotIn(days: number) {
  const date = new Date();
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 9, 30).toISOString();
}

describe('AppointmentsPage', { timeout: 20_000 }, () => {
  it('lists the upcoming inspections before the past ones', async () => {
    server.use(myInspectionsResponse([DONE, UPCOMING]));
    await renderAppRoute('/account/appointments', { auth: signedInAs('user') });

    const rows = await screen.findAllByRole('button', {
      name: new RegExp(ro.appointments.rowEyebrow.split(' · ')[0] ?? ''),
    });
    expect(rows[0]).toHaveTextContent('Str. Paris 3, ap. 9');
    expect(rows[0]).toHaveTextContent(ro.appointments.inspectorPending);
    expect(rows[1]).toHaveTextContent(ro.appointments.inspector.replace('{{name}}', 'Mihai Dobre'));
  });

  it('shows the empty state with a way to book', async () => {
    await renderAppRoute('/account/appointments', { auth: signedInAs('user') });

    expect(await screen.findByText(ro.appointments.empty.title)).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: new RegExp(ro.appointments.empty.book) }),
    ).toHaveAttribute('href', '/inspection');
  });

  it('cancels an upcoming inspection after confirming', async () => {
    let payload: unknown;
    server.use(
      myInspectionsResponse([UPCOMING]),
      http.post(supabaseUrl('/rest/v1/rpc/cancel_inspection'), async ({ request }) => {
        payload = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { user } = await renderAppRoute(`/account/appointments?sheet=${UPCOMING.id}`, {
      auth: signedInAs('user'),
    });

    const drawer = await screen.findByRole('dialog');
    await user.click(within(drawer).getByRole('button', { name: ro.appointments.cancel.open }));
    const confirm = await screen.findByRole('alertdialog');
    await user.click(within(confirm).getByRole('button', { name: ro.appointments.cancel.confirm }));

    await waitFor(() => {
      expect(payload).toEqual({ p_inspection_id: UPCOMING.id });
    });
  });

  it('moves an inspection to another free hour', async () => {
    let payload: unknown;
    server.use(
      myInspectionsResponse([UPCOMING]),
      slotsResponse([{ starts_at: freeSlotIn(2), working: 1, free: 1 }]),
      http.post(supabaseUrl('/rest/v1/rpc/reschedule_inspection'), async ({ request }) => {
        payload = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { user } = await renderAppRoute(
      `/account/appointments?sheet=${UPCOMING.id}&mode=reschedule`,
      { auth: signedInAs('user') },
    );

    const drawer = await screen.findByRole('dialog');
    await user.click(
      await within(drawer).findByRole('button', {
        name: new RegExp(ro.booking.date.firstFree.split('{{')[0] ?? ''),
      }),
    );
    await user.click(
      within(drawer).getByRole('button', { name: ro.appointments.reschedule.confirm }),
    );

    await waitFor(() => {
      expect(payload).toEqual({
        p_inspection_id: UPCOMING.id,
        p_starts_at: freeSlotIn(2),
        p_as_admin: false,
      });
    });
  });

  describe('moving a visit', () => {
    const CHOSEN = bucharestDaysFromToday(2, 9, 30).toISOString();
    const OTHER = bucharestDaysFromToday(3, 13).toISOString();
    const RESCHEDULE_URL = supabaseUrl('/rest/v1/rpc/reschedule_inspection');
    const used = {
      can_reschedule: false,
      reschedule_until: null,
      reschedule_blocked_by: 'reschedule_already_used',
    };

    async function openMove(initial: Partial<MyInspection> = {}) {
      let row: MyInspection = { ...UPCOMING, ...initial };
      let isOffline = false;
      let moves = 0;
      let answer: () => Response | Promise<Response> = () =>
        new HttpResponse(null, { status: 204 });
      server.use(
        http.post(supabaseUrl('/rest/v1/rpc/my_inspections'), () =>
          isOffline ? HttpResponse.error() : HttpResponse.json([row]),
        ),
        slotsResponse([
          { starts_at: UPCOMING.starts_at, working: 2, free: 1 },
          { starts_at: CHOSEN, working: 1, free: 1 },
        ]),
        http.post(RESCHEDULE_URL, () => {
          moves += 1;
          return answer();
        }),
      );
      const view = await renderAppRoute(
        `/account/appointments?sheet=${UPCOMING.id}&mode=reschedule`,
        { auth: signedInAs('user') },
      );
      const drawer = await screen.findByRole('dialog');
      return {
        ...view,
        drawer,
        moves: () => moves,
        answerWith: (next: typeof answer) => {
          answer = next;
        },
        change: (next: Partial<MyInspection>) => {
          row = { ...row, ...next };
        },
        setOffline: (next: boolean) => {
          isOffline = next;
        },
        confirm: async () => {
          await view.user.click(
            await within(drawer).findByRole('button', {
              name: new RegExp(ro.booking.date.firstFree.split('{{')[0] ?? ''),
            }),
          );
          await view.user.click(
            within(drawer).getByRole('button', { name: ro.appointments.reschedule.confirm }),
          );
        },
      };
    }

    const lost = () => HttpResponse.error();
    const UNKNOWN_MOVE = /Nu știm dacă vizita s-a mutat pe/u;
    const LIST_NOTE = ro.appointments.unsure.move;

    async function loseTheMove(isSaved: boolean) {
      const page = await openMove();
      page.answerWith(() => {
        page.setOffline(true);
        if (isSaved) {
          page.change({ ...used, starts_at: CHOSEN });
        }
        return lost();
      });
      await page.confirm();
      await within(page.drawer).findByText(UNKNOWN_MOVE);
      const drawer = within(page.drawer);
      return {
        ...page,
        inDrawer: drawer,
        back: () =>
          page.user.click(drawer.getByRole('button', { name: ro.appointments.reschedule.back })),
      };
    }

    it('keeps the warning in the details and the list until the visits are read again', async () => {
      const page = await loseTheMove(true);
      const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView');
      onTestFinished(() => {
        scrollIntoView.mockRestore();
      });

      await page.back();

      expect(await page.inDrawer.findByText(ro.appointments.rows.date)).toBeInTheDocument();
      expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
      expect(page.inDrawer.getByText(UNKNOWN_MOVE)).toBeInTheDocument();
      expect(page.inDrawer.queryByText(/Poți muta vizita o singură dată/u)).not.toBeInTheDocument();
      expect(
        page.inDrawer.queryByRole('button', { name: ro.appointments.reschedule.open }),
      ).not.toBeInTheDocument();
      const check = await page.inDrawer.findByRole('button', { name: ro.appointments.checkAgain });
      await page.user.click(
        page.inDrawer.getByRole('button', { name: ro.appointments.cancel.open }),
      );
      const dialog = await screen.findByRole('alertdialog');
      expect(within(dialog).getByText(ro.appointments.cancel.titleUnsure)).toBeInTheDocument();
      await page.user.click(
        within(dialog).getByRole('button', { name: ro.appointments.cancel.keep }),
      );
      await page.user.keyboard('{Escape}');
      expect(await screen.findByText(LIST_NOTE)).toBeInTheDocument();
      expect(check).not.toBeInTheDocument();

      page.setOffline(false);

      await waitFor(
        () => {
          expect(screen.queryByText(LIST_NOTE)).not.toBeInTheDocument();
        },
        { timeout: 8000 },
      );
      expect(screen.getByText(/· 09:30/u)).toBeInTheDocument();
      expect(page.moves()).toBe(1);
    });

    it('reads again on the way back and shows a saved move', async () => {
      const success = vi.spyOn(toast, 'success');
      const page = await loseTheMove(true);
      page.setOffline(false);

      await page.back();

      await waitFor(() => {
        expect(success).toHaveBeenCalledWith(ro.appointments.reschedule.done);
      });
      expect(page.inDrawer.getAllByText(/09:30–11:30/u).length).toBeGreaterThan(0);
      expect(page.inDrawer.queryByText(UNKNOWN_MOVE)).not.toBeInTheDocument();
    });

    it('reads again on the way back and says the visit was not moved', async () => {
      const page = await loseTheMove(false);
      page.setOffline(false);

      await page.back();

      expect(
        await page.inDrawer.findByText(ro.appointments.reschedule.notMoved),
      ).toBeInTheDocument();
      await page.user.click(
        page.inDrawer.getByRole('button', { name: ro.appointments.reschedule.open }),
      );
      expect(
        await page.inDrawer.findByText(ro.appointments.reschedule.confirmNote),
      ).toBeInTheDocument();
      expect(
        page.inDrawer.queryByText(ro.appointments.reschedule.notMoved),
      ).not.toBeInTheDocument();
      expect(page.moves()).toBe(1);
    });

    it.each([
      { isSaved: true, text: ro.appointments.reschedule.done },
      { isSaved: false, text: ro.appointments.reschedule.notMoved },
    ])(
      'settles by itself when a later read answers, saved: $isSaved',
      async ({ isSaved, text }) => {
        const page = await loseTheMove(isSaved);

        page.setOffline(false);

        expect(await page.inDrawer.findByText(text, {}, { timeout: 8000 })).toBeInTheDocument();
        expect(page.inDrawer.queryByText(UNKNOWN_MOVE)).not.toBeInTheDocument();
      },
    );

    it('shows the confirmed time when only the read after it fails', async () => {
      const page = await openMove();
      page.answerWith(() => {
        page.setOffline(true);
        return new HttpResponse(null, { status: 204 });
      });

      await page.confirm();

      expect(
        await within(page.drawer).findByText(roCommon.errors.reasons.reschedule_already_used),
      ).toBeInTheDocument();
      expect(within(page.drawer).getAllByText(/09:30–11:30/u).length).toBeGreaterThan(0);
      expect(within(page.drawer).queryByText(/11:00–13:00/u)).not.toBeInTheDocument();
    });

    it('says it is the only move, never offers the current time and never promises another', async () => {
      const { drawer } = await openMove();

      expect(
        await within(drawer).findByText(ro.appointments.reschedule.confirmNote),
      ).toBeInTheDocument();
      expect(
        await within(drawer).findByRole('button', {
          name: new RegExp(ro.booking.date.firstFree.split('{{')[0] ?? ''),
        }),
      ).toHaveTextContent('09:30');
    });

    it('counts a lost answer as done when the server has the new time', async () => {
      const success = vi.spyOn(toast, 'success');
      const page = await openMove();
      page.answerWith(() => {
        page.change({ ...used, starts_at: CHOSEN });
        return lost();
      });

      await page.confirm();

      await waitFor(() => {
        expect(success).toHaveBeenCalledWith(ro.appointments.reschedule.done);
      });
      expect(
        await within(page.drawer).findByText(roCommon.errors.reasons.reschedule_already_used),
      ).toBeInTheDocument();
      expect(
        within(page.drawer).getByRole('button', { name: ro.appointments.cancel.open }),
      ).toBeEnabled();
    });

    it('says the visit was not moved and lets the client try again', async () => {
      const page = await openMove();
      page.answerWith(lost);

      await page.confirm();

      expect(
        await within(page.drawer).findByText(ro.appointments.reschedule.notMoved),
      ).toBeInTheDocument();
      expect(
        within(page.drawer).getByRole('button', { name: ro.appointments.reschedule.confirm }),
      ).toBeEnabled();
    });

    it('does not guess without signal and only checks, without sending again', async () => {
      const success = vi.spyOn(toast, 'success');
      const page = await openMove();
      page.answerWith(() => {
        page.setOffline(true);
        return lost();
      });
      await page.confirm();
      expect(await within(page.drawer).findByText(UNKNOWN_MOVE)).toHaveTextContent('09:30');

      page.setOffline(false);
      page.change({ ...used, starts_at: CHOSEN });
      await page.user.click(
        within(page.drawer).getByRole('button', { name: ro.appointments.checkAgain }),
      );

      await waitFor(() => {
        expect(success).toHaveBeenCalledWith(ro.appointments.reschedule.done);
      });
      expect(page.moves()).toBe(1);
    });

    it('shows the real time when another tab moved the visit', async () => {
      const page = await openMove();
      page.answerWith(() => {
        page.change({ ...used, starts_at: OTHER });
        return postgrestErrorResponse('P0001', 'reschedule_already_used', 400);
      });

      await page.confirm();

      expect(
        await within(page.drawer).findByText(/Vizita are acum altă oră.*13:00/u),
      ).toBeVisible();
      await page.user.click(
        within(page.drawer).getByRole('button', { name: ro.appointments.reschedule.back }),
      );
      expect(
        await within(page.drawer).findByText(roCommon.errors.reasons.reschedule_already_used),
      ).toBeInTheDocument();
    });

    it.each([
      {
        name: 'too late',
        reason: 'reschedule_too_late',
        next: {
          can_reschedule: false,
          reschedule_until: null,
          reschedule_blocked_by: 'reschedule_too_late',
        },
        text: roCommon.errors.reasons.reschedule_too_late,
      },
      {
        name: 'already started',
        reason: 'inspection_locked',
        next: { status: 'in_progress', can_reschedule: false, can_cancel: false },
        text: ro.appointments.started,
      },
      {
        name: 'cancelled',
        reason: 'inspection_locked',
        next: { status: 'cancelled', can_reschedule: false, can_cancel: false },
        text: ro.appointments.reschedule.cancelledElsewhere,
      },
    ] as const)('explains a move refused as $name', async ({ reason, next, text }) => {
      const page = await openMove();
      page.answerWith(() => {
        page.change(next);
        return postgrestErrorResponse('P0001', reason, 400);
      });

      await page.confirm();

      expect(await within(page.drawer).findByText(text)).toBeInTheDocument();
      expect(
        within(page.drawer).queryByRole('button', { name: ro.appointments.reschedule.confirm }),
      ).not.toBeInTheDocument();
    });

    it('sends once and stays open while sending', async () => {
      const page = await openMove();
      let finish: () => void = () => undefined;
      page.answerWith(
        () =>
          new Promise((resolve) => {
            finish = () => {
              page.change({ ...used, starts_at: CHOSEN });
              resolve(new HttpResponse(null, { status: 204 }));
            };
          }),
      );
      await page.confirm();
      await page.user.keyboard('{Escape}');

      expect(page.drawer).toBeInTheDocument();
      const pending = within(page.drawer).getByRole('button', {
        name: ro.appointments.reschedule.pending,
      });
      expect(pending).toBeDisabled();
      expect(
        within(page.drawer).getByRole('button', { name: ro.appointments.reschedule.back }),
      ).toBeDisabled();
      finish();
      expect(
        await within(page.drawer).findByText(roCommon.errors.reasons.reschedule_already_used),
      ).toBeInTheDocument();
      expect(page.moves()).toBe(1);
    });

    it('explains a direct link when the visit can no longer be moved', async () => {
      const { drawer } = await openMove(used);

      expect(
        await within(drawer).findByText(roCommon.errors.reasons.reschedule_already_used),
      ).toBeInTheDocument();
      expect(
        within(drawer).getByRole('button', { name: ro.appointments.reschedule.back }),
      ).toBeInTheDocument();
    });
  });

  describe('after a lost cancellation', () => {
    async function cancelLost(next: Partial<MyInspection> | 'offline') {
      let isCancelled = false;
      server.use(
        http.post(supabaseUrl('/rest/v1/rpc/my_inspections'), () => {
          if (isCancelled && next === 'offline') {
            return HttpResponse.error();
          }
          return HttpResponse.json([
            isCancelled && next !== 'offline' ? { ...UPCOMING, ...next } : UPCOMING,
          ]);
        }),
        http.post(supabaseUrl('/rest/v1/rpc/cancel_inspection'), () => {
          isCancelled = true;
          return HttpResponse.error();
        }),
      );
      const { user } = await renderAppRoute(`/account/appointments?sheet=${UPCOMING.id}`, {
        auth: signedInAs('user'),
      });
      const drawer = await screen.findByRole('dialog');
      await user.click(within(drawer).getByRole('button', { name: ro.appointments.cancel.open }));
      const confirm = await screen.findByRole('alertdialog');
      await user.click(
        within(confirm).getByRole('button', { name: ro.appointments.cancel.confirm }),
      );
      return { confirm, drawer, user };
    }

    it('counts it as done when the server cancelled it', async () => {
      const success = vi.spyOn(toast, 'success');
      await cancelLost({ status: 'cancelled', can_cancel: false, can_reschedule: false });

      await waitFor(() => {
        expect(success).toHaveBeenCalledWith(ro.appointments.cancel.done);
      });
    });

    it('says the visit is still booked', async () => {
      const { confirm } = await cancelLost({});

      expect(
        await within(confirm).findByText(ro.appointments.cancel.notCancelled),
      ).toBeInTheDocument();
    });

    it('does not guess without signal', async () => {
      const { confirm, drawer, user } = await cancelLost('offline');

      expect(await within(confirm).findByText(ro.appointments.cancel.unknown)).toBeInTheDocument();
      expect(
        within(confirm).getByRole('button', { name: ro.appointments.checkAgain }),
      ).toBeEnabled();

      await user.click(within(confirm).getByText(roCommon.actions.close, { selector: 'button' }));
      expect(within(drawer).getByText(ro.appointments.cancel.unknown)).toBeInTheDocument();
      expect(
        within(drawer).queryByRole('button', { name: ro.appointments.reschedule.open }),
      ).not.toBeInTheDocument();
      await user.keyboard('{Escape}');
      expect(await screen.findByText(ro.appointments.unsure.cancel)).toBeInTheDocument();
    });
  });

  it('shows the Romanian time and limit on a phone set to another time zone', async () => {
    vi.stubEnv('TZ', 'America/New_York');
    server.use(myInspectionsResponse([UPCOMING]));
    await renderAppRoute(`/account/appointments?sheet=${UPCOMING.id}`, {
      auth: signedInAs('user'),
    });

    const drawer = await screen.findByRole('dialog');
    expect(within(drawer).getAllByText(/11:00–13:00/u).length).toBeGreaterThan(0);
    expect(within(drawer).getByText(/la 11:00 \(ora României\)/u)).toBeInTheDocument();
    vi.unstubAllEnvs();
  });

  it('offers no changes for an inspection that already took place', async () => {
    server.use(myInspectionsResponse([DONE]));
    await renderAppRoute(`/account/appointments?sheet=${DONE.id}`, { auth: signedInAs('user') });

    const drawer = await screen.findByRole('dialog');
    expect(within(drawer).getByText(ro.appointments.locked)).toBeInTheDocument();
    expect(
      within(drawer).queryByRole('button', { name: ro.appointments.cancel.open }),
    ).not.toBeInTheDocument();
  });

  it('shows the error page when the inspections cannot load', async () => {
    server.use(
      http.post(supabaseUrl('/rest/v1/rpc/my_inspections'), () =>
        HttpResponse.json({ message: 'boom' }, { status: 500 }),
      ),
    );
    await renderAppRoute('/account/appointments', { auth: signedInAs('user') });

    expect(await screen.findByText(roCommon.pages.error.title)).toBeInTheDocument();
  });
});
