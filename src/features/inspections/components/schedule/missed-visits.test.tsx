import { screen, waitFor, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { toast } from 'sonner';
import type { AdminInspection, MissedInspection } from '@/features/inspections';
import ro from '@/i18n/locales/ro/inspections.json';
import roCommon from '@/i18n/locales/ro/common.json';
import { bucharestDay } from '@/lib/bucharest-time';
import { bucharestDaysFromToday } from '@/test/bucharest-date';
import { buildAdminInspection } from '@/test/factories/admin-inspection';
import { signedInAs } from '@/test/factories/auth';
import {
  buildCancelledInspection,
  buildMissedInspection,
} from '@/test/factories/missed-inspection';
import {
  adminInspectionsResponse,
  cancelledInspectionsResponse,
  MIHAI_ID,
  missedInspectionsResponse,
  slotsResponse,
  startedWorkResponse,
  visitStateResponse,
} from '@/test/msw/handlers/inspections';
import { server } from '@/test/msw/server';
import { supabaseUrl } from '@/test/msw/supabase-url';
import { renderAppRoute } from '@/test/render';

const RESOLVE_URL = supabaseUrl('/rest/v1/rpc/resolve_missed_inspection');
const CANCEL_URL = supabaseUrl('/rest/v1/rpc/cancel_inspection');

const FREE_START = bucharestDaysFromToday(1, 9, 30).toISOString();

const copy = ro.schedule;

function refusal(message: string) {
  return HttpResponse.json({ code: 'P0001', message, details: null, hint: null }, { status: 400 });
}

async function openMissed(visit: MissedInspection) {
  server.use(
    missedInspectionsResponse([visit]),
    slotsResponse([{ starts_at: FREE_START, working: 1, free: 1 }]),
  );
  const { user } = await renderAppRoute('/admin/appointments?tab=missed', {
    auth: signedInAs('admin'),
  });
  await user.click(
    await screen.findByRole('button', {
      name: copy.missed.resolveLabel.replace('{{number}}', String(visit.number)),
    }),
  );
  return { user, sheet: await screen.findByRole('dialog') };
}

async function chooseCode(user: UserEvent, sheet: HTMLElement, label: string) {
  await user.click(within(sheet).getByRole('combobox', { name: copy.missed.code }));
  await user.click(await screen.findByRole('option', { name: label }));
}

async function pickFirstFree(user: UserEvent, sheet: HTMLElement) {
  await user.click(
    await within(sheet).findByRole('button', {
      name: new RegExp(ro.booking.date.firstFree.split('{{')[0] ?? ''),
    }),
  );
}

async function openCancelDialog(inspection: AdminInspection) {
  server.use(adminInspectionsResponse([inspection]));
  const date = bucharestDay(new Date(inspection.starts_at));
  const { user } = await renderAppRoute(`/admin/appointments?date=${date}&sheet=${inspection.id}`, {
    auth: signedInAs('admin'),
  });
  await user.click(
    within(await screen.findByRole('dialog')).getByRole('button', { name: copy.drawer.cancel }),
  );
  return { user, confirm: await screen.findByRole('alertdialog') };
}

async function sendCancel(user: UserEvent, confirm: HTMLElement) {
  await user.click(within(confirm).getByRole('button', { name: ro.appointments.cancel.confirm }));
}

beforeEach(() => {
  vi.spyOn(toast, 'success');
  vi.spyOn(toast, 'error');
});

describe('missed visits', { timeout: 20_000 }, () => {
  it('shows an error with retry and no count when the list cannot be loaded', async () => {
    server.use(
      http.post(supabaseUrl('/rest/v1/rpc/admin_missed_inspections'), () => refusal('boom')),
    );
    const { user } = await renderAppRoute('/admin/appointments?tab=missed', {
      auth: signedInAs('admin'),
    });

    expect(await screen.findByText(copy.missed.error)).toBeInTheDocument();
    expect(screen.queryByText(copy.missed.empty.title)).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: copy.tabs.missed })).toBeInTheDocument();

    server.use(missedInspectionsResponse([buildMissedInspection()]));
    await user.click(screen.getByRole('button', { name: roCommon.actions.retry }));
    expect(await screen.findByText(/Strada Memorandului 9/)).toBeInTheDocument();
    expect(
      screen.getByRole('tab', { name: new RegExp(`${copy.tabs.missed}\\s*1`) }),
    ).toBeInTheDocument();
  });

  it('moves a visit and says that the inspector must be assigned again', async () => {
    const visit = buildMissedInspection({ former_inspector_name: 'Mihai Dobre' });
    let payload: unknown;
    server.use(
      http.post(RESOLVE_URL, async ({ request }) => {
        payload = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { user, sheet } = await openMissed(visit);

    expect(within(sheet).getByText(copy.missed.callFirst)).toBeInTheDocument();
    await chooseCode(user, sheet, copy.cancelCode.inspector_missed);
    await pickFirstFree(user, sheet);
    await user.click(within(sheet).getByRole('button', { name: copy.missed.move }));

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(copy.missed.movedUnassigned);
    });
    expect(payload).toEqual({
      p_inspection_id: visit.id,
      p_code: 'inspector_missed',
      p_starts_at: FREE_START,
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('says when the inspector stayed on the moved visit', async () => {
    server.use(visitStateResponse('inspector_assigned', MIHAI_ID));
    const { user, sheet } = await openMissed(buildMissedInspection());

    await chooseCode(user, sheet, copy.cancelCode.inspector_missed);
    await pickFirstFree(user, sheet);
    await user.click(within(sheet).getByRole('button', { name: copy.missed.move }));

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(copy.missed.movedKept);
    });
  });

  it('asks for a reason and for details when the reason is another one', async () => {
    const visit = buildMissedInspection();
    let payload: unknown;
    server.use(
      http.post(RESOLVE_URL, async ({ request }) => {
        payload = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { user, sheet } = await openMissed(visit);
    await user.click(within(sheet).getByRole('radio', { name: copy.missed.action.cancel }));
    const submit = within(sheet).getByRole('button', { name: copy.missed.action.cancel });

    await user.click(submit);
    expect(await within(sheet).findByText(roCommon.validation.required)).toBeInTheDocument();

    await chooseCode(user, sheet, copy.cancelCode.other);
    await user.click(submit);
    expect(await within(sheet).findByText(roCommon.validation.required)).toBeInTheDocument();
    expect(payload).toBeUndefined();

    await user.type(within(sheet).getByLabelText(copy.cancel.reason), 'Drum închis.');
    await user.click(submit);
    await waitFor(() => {
      expect(payload).toEqual({
        p_inspection_id: visit.id,
        p_code: 'other',
        p_reason: 'Drum închis.',
      });
    });
  });

  it('offers the client gave up only for a cancellation', async () => {
    const { user, sheet } = await openMissed(buildMissedInspection());
    await user.click(within(sheet).getByRole('radio', { name: copy.missed.action.cancel }));
    await chooseCode(user, sheet, copy.cancelCode.client_declined);
    await user.click(within(sheet).getByRole('radio', { name: copy.missed.action.move }));

    const code = within(sheet).getByRole('combobox', { name: copy.missed.code });
    expect(code).toHaveTextContent(copy.missed.chooseCode);
    await user.click(code);
    expect(await screen.findByRole('option', { name: copy.cancelCode.other })).toBeInTheDocument();
    expect(
      screen.queryByRole('option', { name: copy.cancelCode.client_declined }),
    ).not.toBeInTheDocument();
  });

  it('keeps the internal details out of the reason written for the client', async () => {
    const { user, sheet } = await openMissed(buildMissedInspection());
    await user.type(within(sheet).getByLabelText(copy.missed.moveReason), 'Notă internă.');
    await user.click(within(sheet).getByRole('radio', { name: copy.missed.action.cancel }));

    expect(within(sheet).getByLabelText(copy.cancel.reason)).toHaveValue('');
    expect(within(sheet).getByText(copy.missed.callFirst)).toBeInTheDocument();
    await user.type(within(sheet).getByLabelText(copy.cancel.reason), 'Drum închis.');
    await user.click(within(sheet).getByRole('radio', { name: copy.missed.action.move }));
    expect(within(sheet).getByLabelText(copy.missed.moveReason)).toHaveValue('Notă internă.');
  });

  it('keeps the reason and the text when the hour was taken', async () => {
    server.use(http.post(RESOLVE_URL, () => refusal('slot_taken')));
    const { user, sheet } = await openMissed(buildMissedInspection());
    await chooseCode(user, sheet, copy.cancelCode.other);
    await user.type(within(sheet).getByLabelText(copy.missed.moveReason), 'Lift blocat.');
    await pickFirstFree(user, sheet);
    await user.click(within(sheet).getByRole('button', { name: copy.missed.move }));

    expect(await within(sheet).findByText(ro.booking.date.taken.title)).toBeInTheDocument();
    expect(within(sheet).getByLabelText(copy.missed.moveReason)).toHaveValue('Lift blocat.');
    expect(within(sheet).getByRole('combobox', { name: copy.missed.code })).toHaveTextContent(
      copy.cancelCode.other,
    );
    expect(within(sheet).getByRole('button', { name: copy.missed.move })).toBeDisabled();
  });

  it('keeps the form after a lost response and reloads the list when it was saved', async () => {
    server.use(http.post(RESOLVE_URL, () => HttpResponse.error()));
    const { user, sheet } = await openMissed(buildMissedInspection());
    await user.click(within(sheet).getByRole('radio', { name: copy.missed.action.cancel }));
    await chooseCode(user, sheet, copy.cancelCode.no_inspector);
    await user.type(within(sheet).getByLabelText(copy.cancel.reason), 'Fără inspector.');
    const submit = within(sheet).getByRole('button', { name: copy.missed.action.cancel });
    await user.click(submit);

    expect(await within(sheet).findByText(copy.saveUncertain)).toBeInTheDocument();
    expect(within(sheet).getByLabelText(copy.cancel.reason)).toHaveValue('Fără inspector.');

    server.use(
      http.post(RESOLVE_URL, () => refusal('inspection_locked')),
      missedInspectionsResponse([]),
    );
    await user.click(submit);
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(copy.visitChanged);
    });
    expect(await screen.findByText(copy.missed.empty.title)).toBeInTheDocument();
  });

  it('opens the same form from the calendar for a visit whose time passed', async () => {
    const inspection = buildAdminInspection({
      starts_at: bucharestDaysFromToday(-1, 14).toISOString(),
      ends_at: bucharestDaysFromToday(-1, 16).toISOString(),
    });
    server.use(adminInspectionsResponse([inspection]));
    const date = bucharestDay(new Date(inspection.starts_at));
    const { user } = await renderAppRoute(
      `/admin/appointments?date=${date}&sheet=${inspection.id}`,
      { auth: signedInAs('admin') },
    );
    const drawer = await screen.findByRole('dialog');

    expect(
      within(drawer).queryByRole('button', { name: copy.drawer.assign }),
    ).not.toBeInTheDocument();
    expect(
      within(drawer).queryByRole('button', { name: ro.appointments.reschedule.open }),
    ).not.toBeInTheDocument();
    await user.click(within(drawer).getByRole('button', { name: copy.missed.open }));
    expect(
      await within(drawer).findByRole('form', { name: copy.missed.formTitle }),
    ).toBeInTheDocument();
  });
});

describe('cancelled visits', { timeout: 20_000 }, () => {
  it('shows the reason, the client and a general label for an unknown code', async () => {
    server.use(
      cancelledInspectionsResponse([
        buildCancelledInspection({
          cancel_code: 'client_declined',
          cancel_reason: 'S-a răzgândit.',
          cancelled_by_name: 'Admin Unu',
          inspector_name: 'Mihai Dobre',
          inspector_phone: '+40722000005',
        }),
        buildCancelledInspection({ cancel_code: 'new_code' as 'other' }),
      ]),
    );
    const { user } = await renderAppRoute('/admin/appointments?tab=cancelled', {
      auth: signedInAs('admin'),
    });

    const list = await screen.findByRole('list', { name: copy.tabs.cancelled });
    expect(within(list).getByText(copy.cancelCode.client_declined)).toBeInTheDocument();
    expect(within(list).getByText(/S-a răzgândit\./)).toBeInTheDocument();
    expect(within(list).getByRole('link', { name: '+40722000005' })).toBeInTheDocument();
    expect(within(list).getAllByText('Ion Țurcanu')).toHaveLength(2);
    await user.click(within(list).getAllByRole('button')[0] ?? list);
    expect(await within(list).findByText(/Admin Unu/)).toBeInTheDocument();
    expect(within(list).getByText(ro.appointments.status.cancelled)).toBeInTheDocument();
  });

  it('loads the next page without repeating a visit', async () => {
    server.use(
      cancelledInspectionsResponse(Array.from({ length: 23 }, () => buildCancelledInspection())),
    );
    const { user } = await renderAppRoute('/admin/appointments?tab=cancelled', {
      auth: signedInAs('admin'),
    });

    const list = await screen.findByRole('list', { name: copy.tabs.cancelled });
    expect(within(list).getAllByRole('listitem')).toHaveLength(20);
    await user.click(screen.getByRole('button', { name: copy.cancelled.more }));
    await waitFor(() => {
      expect(within(list).getAllByRole('listitem')).toHaveLength(23);
    });
    expect(screen.queryByRole('button', { name: copy.cancelled.more })).not.toBeInTheDocument();
  });
});

describe('cancelling as an administrator', { timeout: 20_000 }, () => {
  it('says how much work is lost before cancelling a started inspection', async () => {
    const inspection = buildAdminInspection({ status: 'in_progress' });
    let payload: unknown;
    server.use(
      ...startedWorkResponse(12, 3),
      visitStateResponse('in_progress', MIHAI_ID),
      http.post(CANCEL_URL, async ({ request }) => {
        payload = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { user, confirm } = await openCancelDialog(inspection);

    expect(within(confirm).getByText(copy.cancel.startedText)).toBeInTheDocument();
    expect(await within(confirm).findByText(/12 răspunsuri și 3 poze/)).toBeInTheDocument();
    await user.type(within(confirm).getByLabelText(copy.cancel.reason), 'Acces oprit.');
    await sendCancel(user, confirm);
    await waitFor(() => {
      expect(payload).toEqual({ p_inspection_id: inspection.id, p_reason: 'Acces oprit.' });
    });
  });

  it('still allows cancelling when the work cannot be counted', async () => {
    server.use(
      http.head(
        supabaseUrl('/rest/v1/inspection_answers'),
        () => new HttpResponse(null, { status: 400 }),
      ),
      http.head(
        supabaseUrl('/rest/v1/inspection_media'),
        () => new HttpResponse(null, { status: 400 }),
      ),
      visitStateResponse('in_progress'),
    );
    const { user, confirm } = await openCancelDialog(
      buildAdminInspection({ status: 'in_progress' }),
    );

    expect(await within(confirm).findByText(copy.cancel.lostWorkUnknown)).toBeInTheDocument();
    await user.type(within(confirm).getByLabelText(copy.cancel.reason), 'Acces oprit.');
    await sendCancel(user, confirm);
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(ro.appointments.cancel.done);
    });
  });

  it('does not cancel an inspection that started meanwhile until it is confirmed again', async () => {
    let sent = 0;
    server.use(
      ...startedWorkResponse(1, 0),
      visitStateResponse('in_progress', MIHAI_ID),
      http.post(CANCEL_URL, () => {
        sent += 1;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { user, confirm } = await openCancelDialog(buildAdminInspection());
    await user.type(within(confirm).getByLabelText(copy.cancel.reason), 'Dublură.');
    await sendCancel(user, confirm);

    expect(await within(confirm).findByText(copy.cancel.startedMeanwhile)).toBeInTheDocument();
    expect(within(confirm).getByLabelText(copy.cancel.reason)).toHaveValue('Dublură.');
    expect(sent).toBe(0);
    await sendCancel(user, confirm);
    await waitFor(() => {
      expect(sent).toBe(1);
    });
  });

  it('does not send when the current status cannot be read', async () => {
    let sent = 0;
    server.use(
      http.get(supabaseUrl('/rest/v1/inspections'), () => HttpResponse.error()),
      http.post(CANCEL_URL, () => {
        sent += 1;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { user, confirm } = await openCancelDialog(buildAdminInspection());
    await user.type(within(confirm).getByLabelText(copy.cancel.reason), 'Dublură.');
    await sendCancel(user, confirm);

    expect(await within(confirm).findByText(copy.cancel.checkFailed)).toBeInTheDocument();
    expect(sent).toBe(0);
  });

  it('refuses to cancel an inspection submitted meanwhile', async () => {
    let sent = 0;
    server.use(
      ...startedWorkResponse(40, 9),
      visitStateResponse('completed', MIHAI_ID),
      http.post(CANCEL_URL, () => {
        sent += 1;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { user, confirm } = await openCancelDialog(
      buildAdminInspection({ status: 'in_progress' }),
    );
    await user.type(within(confirm).getByLabelText(copy.cancel.reason), 'Acces oprit.');
    await sendCancel(user, confirm);

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(copy.visitChanged);
    });
    expect(sent).toBe(0);
  });

  it('shows in the history why a visit was moved', async () => {
    const inspection = buildAdminInspection();
    server.use(
      adminInspectionsResponse([inspection]),
      http.post(supabaseUrl('/rest/v1/rpc/inspection_history'), () =>
        HttpResponse.json([
          {
            kind: 'rescheduled',
            actor_name: 'Admin Unu',
            details: { code: 'inspector_missed', note: 'Pană pe drum.' },
            created_at: '2026-11-18T09:00:00.000Z',
          },
        ]),
      ),
    );
    await renderAppRoute(
      `/admin/appointments?date=${bucharestDay(new Date(inspection.starts_at))}&sheet=${inspection.id}`,
      { auth: signedInAs('admin') },
    );

    expect(await screen.findByText(copy.cancelCode.inspector_missed)).toBeInTheDocument();
    expect(screen.getByText('Pană pe drum.')).toBeInTheDocument();
  });
});
