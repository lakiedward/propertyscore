import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { toast } from 'sonner';
import {
  BELOW_LG_QUERY,
  BELOW_MD_QUERY,
  BELOW_SM_QUERY,
  BELOW_W1059_QUERY,
  BELOW_W760_QUERY,
  BELOW_W820_QUERY,
  MD_UP_QUERY,
  TABLET_QUERY,
} from '@/hooks/use-media-query';
import { bucharestDay, bucharestInstant } from '@/lib/bucharest-time';
import { shiftDateKey, weekStartKey } from '@/lib/date-keys';
import { bucharestDaysFromToday } from '@/test/bucharest-date';
import ro from '@/i18n/locales/ro/inspections.json';
import roCommon from '@/i18n/locales/ro/common.json';
import roStaff from '@/i18n/locales/ro/staff.json';
import type { AdminInspection } from '@/features/inspections';
import { buildAdminInspection } from '@/test/factories/admin-inspection';
import { signedInAs } from '@/test/factories/auth';
import { adminInspectionsResponse, MIHAI_ID, slotsResponse } from '@/test/msw/handlers/inspections';
import { matchesQueries, stubMatchMedia } from '@/test/mocks/match-media';
import { server } from '@/test/msw/server';
import { supabaseUrl } from '@/test/msw/supabase-url';
import { renderAppRoute } from '@/test/render';

const OTHER_CITY_ID = 'c4000000-0000-4000-8000-000000000009';

const QUEUED = buildAdminInspection();

const ALL_DAY_HOURS = http.get(supabaseUrl('/rest/v1/inspector_weekly_hours'), () =>
  HttpResponse.json(
    [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
      id: `e5000000-0000-4000-8000-00000000000${String(weekday)}`,
      inspector_id: MIHAI_ID,
      weekday,
      starts_at: '08:00:00',
      ends_at: '20:00:00',
    })),
  ),
);

const ASSIGNED = buildAdminInspection({
  status: 'inspector_assigned',
  inspector_id: MIHAI_ID,
  inspector_name: 'Mihai Dobre',
});

type InspectionsRequest = {
  p_from: string;
  p_to: string;
  p_city_id?: string;
  p_unassigned_only?: boolean;
};

function inspectionsInRange(rows: readonly AdminInspection[], request: InspectionsRequest) {
  return rows.filter((row) => {
    if (request.p_city_id && row.city_id !== request.p_city_id) {
      return false;
    }
    if (request.p_unassigned_only) {
      return row.inspector_id === null;
    }
    const start = new Date(row.starts_at).getTime();
    return start >= Date.parse(request.p_from) && start < Date.parse(request.p_to);
  });
}

function onPhone() {
  stubMatchMedia(
    matchesQueries(
      BELOW_SM_QUERY,
      BELOW_W760_QUERY,
      BELOW_W820_QUERY,
      BELOW_MD_QUERY,
      BELOW_LG_QUERY,
      BELOW_W1059_QUERY,
    ),
  );
}

function onTablet() {
  stubMatchMedia(matchesQueries(MD_UP_QUERY, TABLET_QUERY, BELOW_LG_QUERY, BELOW_W1059_QUERY));
}

function dateOf(inspection: { starts_at: string }) {
  return bucharestDay(new Date(inspection.starts_at));
}

describe('AdminSchedulePage', { timeout: 20_000 }, () => {
  it('lists the unassigned bookings and the inspector columns', async () => {
    server.use(adminInspectionsResponse([QUEUED]));
    await renderAppRoute(`/admin/appointments?date=${dateOf(QUEUED)}`, {
      auth: signedInAs('admin'),
    });

    expect(
      await screen.findByRole('heading', { name: ro.schedule.queue.heading }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(ro.schedule.queue.count_one.replace('{{count}}', '1')),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Calea Circumvalațiunii 41').length).toBeGreaterThan(0);
    expect(
      await screen.findByLabelText(ro.schedule.day.column.replace('{{name}}', 'Mihai Dobre')),
    ).toBeInTheDocument();
  });

  it('assigns an inspector from the drawer', async () => {
    let payload: unknown;
    server.use(
      adminInspectionsResponse([QUEUED]),
      ALL_DAY_HOURS,
      http.post(supabaseUrl('/rest/v1/rpc/assign_inspector'), async ({ request }) => {
        payload = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { user } = await renderAppRoute(
      `/admin/appointments?date=${dateOf(QUEUED)}&sheet=${QUEUED.id}`,
      { auth: signedInAs('admin') },
    );

    const drawer = await screen.findByRole('dialog');
    await user.click(within(drawer).getByRole('combobox', { name: ro.schedule.drawer.inspector }));
    await user.click(await screen.findByRole('option', { name: /Mihai Dobre/ }));
    await user.click(within(drawer).getByRole('button', { name: ro.schedule.drawer.assign }));

    await waitFor(() => {
      expect(payload).toEqual({ p_inspection_id: QUEUED.id, p_inspector_id: MIHAI_ID });
    });
  });

  it('offers in the drawer only the inspectors free at the booking time', async () => {
    server.use(
      adminInspectionsResponse([QUEUED]),
      http.get(supabaseUrl('/rest/v1/inspector_weekly_hours'), () => HttpResponse.json([])),
    );
    const { user } = await renderAppRoute(
      `/admin/appointments?date=${dateOf(QUEUED)}&sheet=${QUEUED.id}`,
      { auth: signedInAs('admin') },
    );

    const drawer = await screen.findByRole('dialog');
    await user.click(within(drawer).getByRole('combobox', { name: ro.schedule.drawer.inspector }));

    expect(await screen.findByText(ro.schedule.drawer.noFree)).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Mihai Dobre/ })).not.toBeInTheDocument();
  });

  it('needs a reason to cancel a booking', async () => {
    let payload: unknown;
    server.use(
      adminInspectionsResponse([QUEUED]),
      http.post(supabaseUrl('/rest/v1/rpc/cancel_inspection'), async ({ request }) => {
        payload = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { user } = await renderAppRoute(
      `/admin/appointments?date=${dateOf(QUEUED)}&sheet=${QUEUED.id}`,
      { auth: signedInAs('admin') },
    );

    const drawer = await screen.findByRole('dialog');
    await user.click(within(drawer).getByRole('button', { name: ro.schedule.drawer.cancel }));
    const confirm = await screen.findByRole('alertdialog', {
      name: ro.schedule.cancel.title.replace('{{number}}', String(QUEUED.number)),
    });
    await user.click(within(confirm).getByRole('button', { name: ro.appointments.cancel.confirm }));
    expect(await within(confirm).findByText(roCommon.validation.required)).toBeInTheDocument();
    expect(payload).toBeUndefined();
    await user.type(
      within(confirm).getByLabelText(ro.schedule.cancel.reason),
      'Proprietarul a vândut locuința.',
    );
    await user.click(within(confirm).getByRole('button', { name: ro.appointments.cancel.confirm }));

    await waitFor(() => {
      expect(payload).toEqual({
        p_inspection_id: QUEUED.id,
        p_reason: 'Proprietarul a vândut locuința.',
      });
    });
  });

  it('opens the booking day from the queue and assigns with one click', async () => {
    let payload: unknown;
    server.use(
      adminInspectionsResponse([QUEUED]),
      ALL_DAY_HOURS,
      http.post(supabaseUrl('/rest/v1/rpc/assign_inspector'), async ({ request }) => {
        payload = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { user } = await renderAppRoute('/admin/appointments', { auth: signedInAs('admin') });

    const card = await screen.findByRole('button', { name: /Calea Circumvalațiunii 41/ });
    await user.click(card);

    expect(card).toHaveAttribute('aria-pressed', 'true');
    await user.click(
      await screen.findByRole('button', {
        name: new RegExp(ro.schedule.assignTo.replace('{{name}}', 'Mihai Dobre')),
      }),
    );

    await waitFor(() => {
      expect(payload).toEqual({ p_inspection_id: QUEUED.id, p_inspector_id: MIHAI_ID });
    });
  });

  it('shows why an inspector who does not work then cannot take the booking', async () => {
    server.use(adminInspectionsResponse([QUEUED]));
    const { user } = await renderAppRoute('/admin/appointments', { auth: signedInAs('admin') });

    await user.click(await screen.findByRole('button', { name: /Calea Circumvalațiunii 41/ }));

    const column = await screen.findByLabelText(
      ro.schedule.day.column.replace('{{name}}', 'Mihai Dobre'),
    );
    expect(await within(column).findByText(ro.schedule.ghost.unavailable)).toBeInTheDocument();
    expect(
      within(column).queryByRole('button', {
        name: new RegExp(ro.schedule.assignTo.replace('{{name}}', 'Mihai Dobre')),
      }),
    ).not.toBeInTheDocument();
  });

  it('shows the chosen inspector in the availability dropdown and names them', async () => {
    await renderAppRoute('/admin/appointments?tab=availability', { auth: signedInAs('admin') });

    expect(
      await screen.findByRole('combobox', { name: ro.schedule.availability.inspector }),
    ).toHaveTextContent('Mihai Dobre');
    const panel = screen.getByRole('region', { name: roStaff.availability.weekly.title });
    expect(within(panel).getByText('Mihai Dobre', { selector: 'strong' })).toBeInTheDocument();
  });

  it('narrows the inspectors to the chosen city', async () => {
    const { user } = await renderAppRoute('/admin/appointments?tab=availability', {
      auth: signedInAs('admin'),
    });

    const city = await screen.findByRole('combobox', { name: ro.schedule.availability.city });
    expect(city).toHaveTextContent(ro.schedule.toolbar.allCities);
    await user.click(city);
    await user.type(
      screen.getByRole('combobox', { name: ro.schedule.availability.citySearch }),
      'timisoara',
    );
    await user.click(screen.getByRole('option', { name: 'Timișoara' }));

    expect(
      await screen.findByRole('combobox', { name: ro.schedule.availability.city }),
    ).toHaveTextContent('Timișoara');
    expect(
      screen.getByRole('combobox', { name: ro.schedule.availability.inspector }),
    ).toHaveTextContent('Mihai Dobre');
  });

  it('filters the queue by city on its own', async () => {
    const elsewhere = buildAdminInspection({
      address_text: 'Bd. Unirii 18',
      city_id: 'c4000000-0000-4000-8000-000000000002',
      city_name: 'București',
    });
    server.use(adminInspectionsResponse([QUEUED, elsewhere]));
    const { user } = await renderAppRoute('/admin/appointments', { auth: signedInAs('admin') });

    const queue = await screen.findByRole('region', { name: ro.schedule.queue.heading });
    expect(
      within(queue).getByText(ro.schedule.queue.count_few.replace('{{count}}', '2')),
    ).toBeInTheDocument();
    await user.click(within(queue).getByRole('combobox', { name: ro.schedule.queue.city }));
    await user.click(await screen.findByRole('option', { name: 'București' }));

    expect(
      await within(queue).findByText(ro.schedule.queue.count_one.replace('{{count}}', '1')),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Bd. Unirii 18/ })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Calea Circumvalațiunii 41/ }),
    ).not.toBeInTheDocument();
  });

  it('drops the chosen booking when a calendar filter changes', async () => {
    server.use(adminInspectionsResponse([QUEUED]), ALL_DAY_HOURS);
    const { user } = await renderAppRoute('/admin/appointments', { auth: signedInAs('admin') });

    const card = await screen.findByRole('button', { name: /Calea Circumvalațiunii 41/ });
    await user.click(card);
    expect(card).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('combobox', { name: ro.schedule.toolbar.inspector }));
    await user.click(await screen.findByRole('option', { name: /Mihai Dobre/ }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Calea Circumvalațiunii 41/ })).toHaveAttribute(
        'aria-pressed',
        'false',
      );
    });
  });

  it('hides the queue and brings it back', async () => {
    server.use(adminInspectionsResponse([QUEUED]));
    const { user } = await renderAppRoute('/admin/appointments', { auth: signedInAs('admin') });

    await user.click(await screen.findByRole('button', { name: ro.schedule.queue.hide }));

    expect(
      screen.queryByRole('region', { name: ro.schedule.queue.heading }),
    ).not.toBeInTheDocument();
    await user.click(
      screen.getByRole('button', {
        name: ro.schedule.queue.show_one.replace('{{count}}', '1'),
      }),
    );

    expect(
      await screen.findByRole('region', { name: ro.schedule.queue.heading }),
    ).toBeInTheDocument();
  });

  it('closes the drawer after a cancellation confirmed in the dialog', async () => {
    server.use(adminInspectionsResponse([QUEUED]));
    const { user } = await renderAppRoute(
      `/admin/appointments?date=${dateOf(QUEUED)}&sheet=${QUEUED.id}`,
      { auth: signedInAs('admin') },
    );

    const drawer = await screen.findByRole('dialog');
    await user.click(within(drawer).getByRole('button', { name: ro.schedule.drawer.cancel }));
    const confirm = await screen.findByRole('alertdialog');
    await user.type(within(confirm).getByLabelText(ro.schedule.cancel.reason), 'Dublură.');
    await user.click(within(confirm).getByRole('button', { name: ro.appointments.cancel.confirm }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('puts the booking back in the queue when the assignment is undone', async () => {
    let unassigned: unknown;
    server.use(
      adminInspectionsResponse([QUEUED]),
      ALL_DAY_HOURS,
      http.post(supabaseUrl('/rest/v1/rpc/unassign_inspector'), async ({ request }) => {
        unassigned = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { user } = await renderAppRoute('/admin/appointments', { auth: signedInAs('admin') });

    await user.click(await screen.findByRole('button', { name: /Calea Circumvalațiunii 41/ }));
    await user.click(
      await screen.findByRole('button', {
        name: new RegExp(ro.schedule.assignTo.replace('{{name}}', 'Mihai Dobre')),
      }),
    );
    await user.click(await screen.findByRole('button', { name: ro.schedule.undo }));

    await waitFor(() => {
      expect(unassigned).toEqual({ p_inspection_id: QUEUED.id });
    });
  });

  it('removes the inspector of an assigned booking from the drawer', async () => {
    const assigned = buildAdminInspection({
      status: 'inspector_assigned',
      inspector_id: MIHAI_ID,
      inspector_name: 'Mihai Dobre',
    });
    let payload: unknown;
    server.use(
      adminInspectionsResponse([assigned]),
      ALL_DAY_HOURS,
      http.post(supabaseUrl('/rest/v1/rpc/unassign_inspector'), async ({ request }) => {
        payload = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { user } = await renderAppRoute(
      `/admin/appointments?date=${dateOf(assigned)}&sheet=${assigned.id}`,
      { auth: signedInAs('admin') },
    );

    const drawer = await screen.findByRole('dialog');
    await user.click(within(drawer).getByRole('button', { name: ro.schedule.drawer.unassign }));

    await waitFor(() => {
      expect(payload).toEqual({ p_inspection_id: assigned.id });
    });
  });

  it('moves a booking to the first free hour from the drawer', async () => {
    const freeStart = bucharestDaysFromToday(1, 9, 30).toISOString();
    let payload: unknown;
    server.use(
      adminInspectionsResponse([QUEUED]),
      slotsResponse([{ starts_at: freeStart, working: 1, free: 1 }]),
      http.post(supabaseUrl('/rest/v1/rpc/reschedule_inspection'), async ({ request }) => {
        payload = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { user } = await renderAppRoute(
      `/admin/appointments?date=${dateOf(QUEUED)}&sheet=${QUEUED.id}&mode=reschedule`,
      { auth: signedInAs('admin') },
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
        p_inspection_id: QUEUED.id,
        p_starts_at: freeStart,
        p_as_admin: true,
      });
    });
  });

  it('shows the bookings of the week on the week board', async () => {
    server.use(adminInspectionsResponse([QUEUED]));
    await renderAppRoute(`/admin/appointments?view=week&date=${dateOf(QUEUED)}`, {
      auth: signedInAs('admin'),
    });

    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /Calea Circumvalațiunii 41/ })).toHaveLength(2);
    });
    expect(screen.getByRole('radio', { name: ro.schedule.toolbar.views.week })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  it('shows placeholders instead of the board and the queue while they load', async () => {
    server.use(
      http.post(
        supabaseUrl('/rest/v1/rpc/admin_inspections'),
        () => new Promise<Response>(() => undefined),
      ),
    );
    await renderAppRoute('/admin/appointments', { auth: signedInAs('admin') });

    expect(await screen.findByRole('tab', { name: ro.schedule.tabs.calendar })).toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: ro.schedule.queue.heading }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText(ro.schedule.day.column.replace('{{name}}', 'Mihai Dobre')),
    ).not.toBeInTheDocument();
  });

  it('lists the day visits on a phone and opens the queue in a sheet', async () => {
    onPhone();
    server.use(adminInspectionsResponse([QUEUED]));
    const { user } = await renderAppRoute(`/admin/appointments?date=${dateOf(QUEUED)}`, {
      auth: signedInAs('admin'),
    });

    const calendar = await screen.findByRole('region', { name: ro.schedule.phone.calendarLabel });
    expect(
      await within(calendar).findByRole('heading', {
        name: ro.schedule.phone.dayVisits_one.replace('{{count}}', '1'),
      }),
    ).toBeInTheDocument();
    expect(
      within(calendar).getByRole('button', { name: /Calea Circumvalațiunii 41/ }),
    ).toHaveTextContent(ro.schedule.phone.noInspector);
    expect(
      screen.queryByLabelText(ro.schedule.day.column.replace('{{name}}', 'Mihai Dobre')),
    ).not.toBeInTheDocument();

    await user.click(
      screen.getByRole('button', {
        name: new RegExp(ro.schedule.phone.queueBanner_one.replace('{{count}}', '1')),
      }),
    );

    expect(
      await screen.findByRole('dialog', { name: ro.schedule.queue.heading }),
    ).toBeInTheDocument();
  });

  it('shows one inspector week on a phone and opens a day from it', async () => {
    onPhone();
    server.use(adminInspectionsResponse([ASSIGNED]));
    const { user } = await renderAppRoute(
      `/admin/appointments?view=week&date=${dateOf(ASSIGNED)}`,
      { auth: signedInAs('admin') },
    );

    const week = await screen.findByRole('group', { name: ro.schedule.phone.weekGrid });
    expect(
      await within(week).findByRole('button', {
        name: /Calea Circumvalațiunii 41, Mihai Dobre$/,
      }),
    ).toBeInTheDocument();

    await user.click(within(week).getByRole('button', { name: /, 1 vizită$/ }));

    expect(
      await screen.findByRole('radio', { name: ro.schedule.toolbar.views.day }),
    ).toHaveAttribute('aria-checked', 'true');
  });

  it('says on a phone when the queue cannot be loaded instead of calling it empty', async () => {
    onPhone();
    server.use(
      http.post(supabaseUrl('/rest/v1/rpc/admin_inspections'), async ({ request }) => {
        const body = (await request.json()) as { p_unassigned_only?: boolean };
        return body.p_unassigned_only
          ? HttpResponse.json({ message: 'boom' }, { status: 500 })
          : HttpResponse.json([]);
      }),
    );
    await renderAppRoute('/admin/appointments', { auth: signedInAs('admin') });

    expect(await screen.findByText(ro.schedule.phone.queueError.title)).toBeInTheDocument();
    expect(screen.queryByText(ro.schedule.phone.queueEmpty)).not.toBeInTheDocument();
  });

  it('confirms on a phone the assignment of a booking from another week', async () => {
    onPhone();
    const success = vi.spyOn(toast, 'success');
    let booking = buildAdminInspection({
      starts_at: bucharestDaysFromToday(8, 14).toISOString(),
      ends_at: bucharestDaysFromToday(8, 16).toISOString(),
    });
    server.use(
      ALL_DAY_HOURS,
      http.post(supabaseUrl('/rest/v1/rpc/admin_inspections'), async ({ request }) =>
        HttpResponse.json(
          inspectionsInRange([booking], (await request.json()) as InspectionsRequest),
        ),
      ),
      http.post(supabaseUrl('/rest/v1/rpc/assign_inspector'), () => {
        booking = {
          ...booking,
          status: 'inspector_assigned',
          inspector_id: MIHAI_ID,
          inspector_name: 'Mihai Dobre',
        };
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { user, router } = await renderAppRoute(`/admin/appointments?city=${OTHER_CITY_ID}`, {
      auth: signedInAs('admin'),
    });

    await user.click(
      await screen.findByRole('button', {
        name: new RegExp(ro.schedule.phone.queueBanner_one.replace('{{count}}', '1')),
      }),
    );
    const queue = await screen.findByRole('dialog', { name: ro.schedule.queue.heading });
    await user.click(within(queue).getByRole('button', { name: /Calea Circumvalațiunii 41/ }));
    await user.click(await screen.findByRole('combobox', { name: ro.schedule.drawer.inspector }));
    await user.click(await screen.findByRole('option', { name: /Mihai Dobre/ }));
    await user.click(screen.getByRole('button', { name: ro.schedule.drawer.assign }));

    await waitFor(() => {
      expect(success).toHaveBeenCalledWith(ro.schedule.drawer.assignedToast);
    });
    expect(
      await screen.findByRole('button', { name: ro.schedule.drawer.unassign }),
    ).toBeInTheDocument();
    expect(router.state.location.search).toMatchObject({
      date: dateOf(booking),
      city: booking.city_id,
      sheet: booking.id,
    });
  });

  it('does not call a day empty on a phone while its week loads', async () => {
    onPhone();
    const sunday = shiftDateKey(weekStartKey(bucharestDay(new Date())), 6);
    const monday = shiftDateKey(sunday, 1);
    const booking = buildAdminInspection({
      starts_at: bucharestInstant(monday, '14:00').toISOString(),
      ends_at: bucharestInstant(monday, '16:00').toISOString(),
    });
    let showNextWeek: () => void = () => undefined;
    const nextWeek = new Promise<void>((resolve) => {
      showNextWeek = resolve;
    });
    server.use(
      http.post(supabaseUrl('/rest/v1/rpc/admin_inspections'), async ({ request }) => {
        const body = (await request.json()) as InspectionsRequest;
        const rows = inspectionsInRange([booking], body);
        if (!body.p_unassigned_only && rows.length > 0) {
          await nextWeek;
        }
        return HttpResponse.json(rows);
      }),
    );
    const { user } = await renderAppRoute(`/admin/appointments?date=${sunday}`, {
      auth: signedInAs('admin'),
    });
    expect(await screen.findByText(ro.schedule.phone.emptyDay.title)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: ro.schedule.toolbar.next }));

    await waitFor(() => {
      expect(screen.queryByText(ro.schedule.phone.emptyDay.title)).not.toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: /, 0 vizite$/ })).not.toBeInTheDocument();

    showNextWeek();

    expect(
      await screen.findByRole('heading', {
        name: ro.schedule.phone.dayVisits_one.replace('{{count}}', '1'),
      }),
    ).toBeInTheDocument();
  });

  it('opens the queue from the board header on a tablet', async () => {
    onTablet();
    server.use(adminInspectionsResponse([QUEUED]));
    const { user } = await renderAppRoute(`/admin/appointments?date=${dateOf(QUEUED)}`, {
      auth: signedInAs('admin'),
    });

    await user.click(
      await screen.findByRole('button', {
        name: ro.schedule.queue.show_one.replace('{{count}}', '1'),
      }),
    );

    const sheet = await screen.findByRole('dialog', { name: ro.schedule.queue.heading });
    expect(within(sheet).getByText('Calea Circumvalațiunii 41')).toBeInTheDocument();
  });

  it('says when neither the queue nor the calendar can be loaded and recovers on retry', async () => {
    let isDown = true;
    server.use(
      ALL_DAY_HOURS,
      http.post(supabaseUrl('/rest/v1/rpc/admin_inspections'), async ({ request }) =>
        isDown
          ? HttpResponse.json({ message: 'boom' }, { status: 500 })
          : HttpResponse.json(
              inspectionsInRange([QUEUED], (await request.json()) as InspectionsRequest),
            ),
      ),
    );
    const { user } = await renderAppRoute(`/admin/appointments?date=${dateOf(QUEUED)}`, {
      auth: signedInAs('admin'),
    });

    const queue = await screen.findByRole('region', { name: ro.schedule.queue.heading });
    expect(await within(queue).findByText(ro.schedule.phone.queueError.title)).toBeInTheDocument();
    expect(await screen.findByText(ro.schedule.phone.calendarError.title)).toBeInTheDocument();
    expect(screen.queryByText(ro.schedule.queue.empty.text)).not.toBeInTheDocument();
    expect(screen.queryByText(/alocate$/)).not.toBeInTheDocument();
    expect(screen.queryByText(/fără inspector$/)).not.toBeInTheDocument();

    isDown = false;
    for (const retry of screen.getAllByRole('button', { name: roCommon.actions.retry })) {
      await user.click(retry);
    }

    expect(await within(queue).findByText('Calea Circumvalațiunii 41')).toBeInTheDocument();
    expect(
      await screen.findByLabelText(ro.schedule.day.column.replace('{{name}}', 'Mihai Dobre')),
    ).toBeInTheDocument();
  });

  it('does not show every inspector as unavailable when their hours cannot be loaded', async () => {
    server.use(
      adminInspectionsResponse([QUEUED]),
      http.get(supabaseUrl('/rest/v1/inspector_weekly_hours'), () =>
        HttpResponse.json({ message: 'boom' }, { status: 500 }),
      ),
    );
    await renderAppRoute(`/admin/appointments?date=${dateOf(QUEUED)}`, {
      auth: signedInAs('admin'),
    });

    expect(await screen.findByText(ro.schedule.phone.calendarError.title)).toBeInTheDocument();
    expect(screen.queryByText(ro.schedule.day.unavailable)).not.toBeInTheDocument();
    expect(screen.queryByText(/program de lucru$/)).not.toBeInTheDocument();
  });

  it.each([
    ['a computer', () => undefined],
    ['a phone', onPhone],
  ])('points on %s to the inspector who has no working hours', async (_screen, setScreen) => {
    setScreen();
    server.use(adminInspectionsResponse([]));
    const { user } = await renderAppRoute('/admin/appointments', { auth: signedInAs('admin') });

    expect(
      await screen.findByText(ro.schedule.missingHours.title_one.replace('{{count}}', '1')),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole('link', {
        name: ro.schedule.missingHours.open.replace('{{name}}', 'Mihai Dobre'),
      }),
    );

    expect(await screen.findByText(roStaff.availability.weekly.title)).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: ro.schedule.tabs.availability })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('stays quiet about hours when every inspector has them', async () => {
    server.use(adminInspectionsResponse([]), ALL_DAY_HOURS);
    await renderAppRoute('/admin/appointments', { auth: signedInAs('admin') });

    expect(
      await screen.findByLabelText(ro.schedule.day.column.replace('{{name}}', 'Mihai Dobre')),
    ).toBeInTheDocument();
    expect(screen.queryByText(/program de lucru$/)).not.toBeInTheDocument();
  });

  it('does not say there are no inspectors when they cannot be loaded', async () => {
    server.use(
      http.post(supabaseUrl('/rest/v1/rpc/admin_inspectors'), () =>
        HttpResponse.json({ message: 'boom' }, { status: 500 }),
      ),
    );
    await renderAppRoute('/admin/appointments?tab=availability', { auth: signedInAs('admin') });

    expect(await screen.findByText(ro.schedule.loadError.inspectors)).toBeInTheDocument();
    expect(screen.queryByText(ro.schedule.availability.empty.title)).not.toBeInTheDocument();
  });
});
