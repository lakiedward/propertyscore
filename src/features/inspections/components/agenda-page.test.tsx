import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import roCommon from '@/i18n/locales/ro/common.json';
import ro from '@/i18n/locales/ro/inspections.json';
import { buildAgendaInspection } from '@/test/factories/agenda-inspection';
import { signedInAs } from '@/test/factories/auth';
import { agendaResponse } from '@/test/msw/handlers/inspections';
import { server } from '@/test/msw/server';
import { supabaseUrl } from '@/test/msw/supabase-url';
import { renderAppRoute } from '@/test/render';

const NOW = new Date(2026, 10, 24, 8, 0);

function at(day: number, hour: number, minute = 0) {
  return new Date(2026, 10, day, hour, minute).toISOString();
}

describe('AgendaPage', { timeout: 20_000 }, () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows today's inspections and the next one in the hero", async () => {
    const next = buildAgendaInspection({
      address_text: 'Str. Școlii 12',
      starts_at: at(24, 9, 30),
      ends_at: at(24, 11, 30),
    });
    server.use(agendaResponse([next]));
    await renderAppRoute('/field', { auth: signedInAs('user', 'inspector') });

    const card = await screen.findByRole('article', { name: 'Str. Școlii 12' });
    expect(within(card).getByText(ro.agenda.status.inspector_assigned)).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: ro.agenda.navigate })).toHaveAttribute(
      'href',
      expect.stringContaining('google.com/maps/dir'),
    );
    expect(
      within(card).getByRole('button', { name: new RegExp(`^${ro.agenda.start}`, 'u') }),
    ).toBeDisabled();
    expect(
      screen.getByRole('button', { name: new RegExp(`^${ro.agenda.next.start}`, 'u') }),
    ).toBeDisabled();
  });

  it('opens the inspection once its start window begins and continues one in progress', async () => {
    vi.setSystemTime(new Date(2026, 10, 24, 9, 0));
    const startable = buildAgendaInspection({
      address_text: 'Str. Școlii 12',
      starts_at: at(24, 9, 30),
      ends_at: at(24, 11, 30),
    });
    const started = buildAgendaInspection({
      address_text: 'Calea Aradului 52',
      status: 'in_progress',
      starts_at: at(24, 13, 0),
      ends_at: at(24, 15, 0),
      answered_count: 12,
      question_count: 44,
    });
    server.use(agendaResponse([startable, started]));
    await renderAppRoute('/field', { auth: signedInAs('inspector') });

    const card = await screen.findByRole('article', { name: 'Str. Școlii 12' });
    expect(within(card).getByRole('link', { name: ro.agenda.start })).toHaveAttribute(
      'href',
      `/field/inspections/${startable.id}`,
    );
    const inProgress = screen.getByRole('article', { name: 'Calea Aradului 52' });
    expect(
      within(inProgress).getByText(
        ro.agenda.inProgress.replace('{{answered}}', '12').replace('{{total}}', '44'),
      ),
    ).toBeInTheDocument();
    expect(within(inProgress).getByRole('link', { name: ro.agenda.continue })).toBeInTheDocument();
  });

  it('shows a visit marked without access and starts with the next one', async () => {
    vi.setSystemTime(new Date(2026, 10, 24, 10, 0));
    const marked = buildAgendaInspection({
      address_text: 'Str. Școlii 12',
      starts_at: at(24, 9, 30),
      ends_at: at(24, 11, 30),
      access_reported_at: at(24, 9, 50),
      access_reason: 'nobody_answers',
    });
    const closed = buildAgendaInspection({
      address_text: 'Str. Mureș 14',
      starts_at: at(24, 9, 45),
      ends_at: at(24, 11, 45),
      access_reported_at: at(24, 9, 55),
      access_reason: 'told_cancelled',
    });
    const next = buildAgendaInspection({
      address_text: 'Calea Aradului 52',
      starts_at: at(24, 10, 30),
      ends_at: at(24, 12, 30),
    });
    server.use(agendaResponse([marked, closed, next]));
    await renderAppRoute('/field', { auth: signedInAs('inspector') });

    const card = await screen.findByRole('article', { name: 'Str. Școlii 12' });
    expect(within(card).getByText(ro.agenda.inReview)).toBeInTheDocument();
    expect(within(card).getByText(ro.agenda.noAccess)).toBeInTheDocument();
    expect(within(card).queryByRole('link', { name: ro.agenda.start })).not.toBeInTheDocument();
    expect(within(card).getByRole('link', { name: ro.agenda.openVisit })).toHaveAttribute(
      'href',
      `/field/inspections/${marked.id}`,
    );
    expect(
      within(screen.getByRole('article', { name: 'Str. Mureș 14' })).getByText(ro.agenda.notHeld),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: ro.agenda.next.start })).toHaveAttribute(
      'href',
      `/field/inspections/${next.id}`,
    );
  });

  it('keeps unfinished work above the day list, whatever day is chosen', async () => {
    const sentBack = buildAgendaInspection({
      address_text: 'Str. Mureș 14',
      status: 'completed',
      review_status: 'changes_requested',
      changes_requested_at: at(23, 12),
      submitted_at: at(14, 12),
      starts_at: at(24, 7),
      ends_at: at(24, 9),
    });
    const leftOpen = buildAgendaInspection({
      address_text: 'Str. Bega 3',
      status: 'in_progress',
      starts_at: at(14, 9),
      ends_at: at(14, 11),
      answered_count: 12,
    });
    const today = buildAgendaInspection({
      address_text: 'Calea Aradului 52',
      status: 'in_progress',
      starts_at: at(24, 13),
      ends_at: at(24, 15),
    });
    server.use(agendaResponse([leftOpen, sentBack, today]));
    const { user } = await renderAppRoute('/field', { auth: signedInAs('inspector') });

    const todo = await screen.findByRole('region', {
      name: ro.agenda.todo.title.replace('{{count}}', '2'),
    });
    const links = within(todo).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      `/field/inspections/${sentBack.id}`,
      `/field/inspections/${leftOpen.id}`,
    ]);
    expect(screen.getByRole('article', { name: 'Calea Aradului 52' })).toBeInTheDocument();
    expect(screen.queryByRole('article', { name: 'Str. Mureș 14' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: ro.agenda.days.tomorrow }));
    expect(await screen.findByText(ro.agenda.empty.day)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: /^De completat/u })).toBeInTheDocument();
  });

  it('opens a sent inspection from the day list', async () => {
    const sent = buildAgendaInspection({
      address_text: 'Str. Mureș 14',
      status: 'completed',
      review_status: 'submitted',
      submitted_at: at(24, 7, 45),
      starts_at: at(24, 6),
      ends_at: at(24, 8),
    });
    server.use(agendaResponse([sent]));
    await renderAppRoute('/field', { auth: signedInAs('inspector') });

    const card = await screen.findByRole('article', { name: 'Str. Mureș 14' });
    expect(within(card).getByRole('link', { name: /^Trimis/u })).toHaveAttribute(
      'href',
      `/field/inspections/${sent.id}`,
    );
    expect(screen.queryByRole('region', { name: /^De completat/u })).not.toBeInTheDocument();
  });

  it('points to the next inspection when the chosen day is empty', async () => {
    server.use(
      agendaResponse([
        buildAgendaInspection({
          address_text: 'Calea Aradului 52',
          starts_at: at(26, 9),
          ends_at: at(26, 11),
        }),
      ]),
    );
    await renderAppRoute('/field?day=tomorrow', { auth: signedInAs('user', 'inspector') });

    expect(await screen.findByText(ro.agenda.empty.day)).toBeInTheDocument();
    expect(screen.getByText(/Calea Aradului 52\.$/)).toBeInTheDocument();
  });

  it('switches to the week from the day control', async () => {
    server.use(
      agendaResponse([
        buildAgendaInspection({
          address_text: 'Calea Aradului 52',
          starts_at: at(27, 9),
          ends_at: at(27, 11),
        }),
      ]),
    );
    const { user } = await renderAppRoute('/field', { auth: signedInAs('user', 'inspector') });

    await user.click(await screen.findByRole('radio', { name: ro.agenda.days.week }));

    expect(await screen.findByRole('article', { name: 'Calea Aradului 52' })).toBeInTheDocument();
  });

  it('says so when no inspection is assigned', async () => {
    await renderAppRoute('/field', { auth: signedInAs('user', 'inspector') });

    expect(await screen.findByText(ro.agenda.next.emptyTitle)).toBeInTheDocument();
    expect(screen.getByText(ro.agenda.empty.day)).toBeInTheDocument();
  });

  it('shows the error page when the agenda cannot load', async () => {
    server.use(
      http.post(supabaseUrl('/rest/v1/rpc/inspector_agenda'), () =>
        HttpResponse.json({ message: 'boom' }, { status: 500 }),
      ),
    );
    await renderAppRoute('/field', { auth: signedInAs('inspector') });

    expect(await screen.findByText(roCommon.pages.error.title)).toBeInTheDocument();
  });
});
