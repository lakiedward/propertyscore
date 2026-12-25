import { act, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { toast } from 'sonner';
import type { AwaitingInspection, MissedInspection, VisitDecision } from '@/features/inspections';
import ro from '@/i18n/locales/ro/inspections.json';
import roCommon from '@/i18n/locales/ro/common.json';
import { bucharestDay } from '@/lib/bucharest-time';
import { bucharestDaysFromToday } from '@/test/bucharest-date';
import { buildAdminInspection } from '@/test/factories/admin-inspection';
import { signedInAs } from '@/test/factories/auth';
import {
  buildAwaitingInspection,
  buildCancelledInspection,
  buildMarkedInspection,
  buildMissedInspection,
  buildVisitDecision,
} from '@/test/factories/missed-inspection';
import {
  adminInspectionsResponse,
  awaitingInspectionsResponse,
  cancelledInspectionsResponse,
  missedInspectionsResponse,
  slotsResponse,
  visitDecisionsResponse,
  visitStateResponse,
} from '@/test/msw/handlers/inspections';
import { server } from '@/test/msw/server';
import { supabaseUrl } from '@/test/msw/supabase-url';
import { renderAppRoute } from '@/test/render';

const copy = ro.schedule;
const { outcome } = copy.decision;

const rpc = (name: string) => supabaseUrl(`/rest/v1/rpc/${name}`);

function refusal(message: string) {
  return HttpResponse.json({ code: 'P0001', message, details: null, hint: null }, { status: 400 });
}

function labelled(template: string, number: number) {
  return template.replace('{{number}}', String(number));
}

function recordCalls(name: string, respond: () => Response, onSent?: () => void) {
  const calls: unknown[] = [];
  server.use(
    http.post(rpc(name), async ({ request }) => {
      calls.push(await request.json());
      onSent?.();
      return respond();
    }),
  );
  return calls;
}

const done = () => new HttpResponse(null, { status: 204 });

async function openMissed(visit: MissedInspection) {
  server.use(missedInspectionsResponse([visit]));
  const { user, queryClient } = await renderAppRoute('/admin/appointments?tab=missed', {
    auth: signedInAs('admin'),
  });
  await user.click(
    await screen.findByRole('button', { name: labelled(copy.missed.resolveLabel, visit.number) }),
  );
  const reread = () => act(() => queryClient.invalidateQueries());
  return { user, reread, sheet: await screen.findByRole('dialog') };
}

async function openAwaiting(visit: AwaitingInspection, decision: VisitDecision) {
  server.use(
    awaitingInspectionsResponse([visit]),
    visitDecisionsResponse([decision]),
    visitStateResponse('awaiting_reschedule'),
  );
  const { user, queryClient } = await renderAppRoute('/admin/appointments?tab=missed', {
    auth: signedInAs('admin'),
  });
  await user.click(
    await screen.findByRole('button', { name: labelled(copy.awaiting.openLabel, visit.number) }),
  );
  const reread = () => act(() => queryClient.invalidateQueries());
  return { user, reread, sheet: await screen.findByRole('dialog') };
}

function awaitingPair(overrides: Partial<AwaitingInspection> = {}) {
  const decision = buildVisitDecision({ informed_at: overrides.informed_at ?? null });
  return { decision, visit: buildAwaitingInspection({ outcome_id: decision.id, ...overrides }) };
}

beforeEach(() => {
  vi.spyOn(toast, 'success');
  vi.spyOn(toast, 'error');
});

describe('deciding on a visit without access', { timeout: 20_000 }, () => {
  it('shows what the inspector declared and what the server recorded', async () => {
    const { sheet } = await openMissed(buildMarkedInspection({ access_note: 'Poarta închisă.' }));

    expect(within(sheet).getByText(copy.mark.reasons.nobody_answers)).toBeInTheDocument();
    expect(within(sheet).getByText('13:58')).toBeInTheDocument();
    expect(within(sheet).getByText('14:02, 14:09')).toBeInTheDocument();
    expect(within(sheet).getByText(copy.mark.notRecorded)).toBeInTheDocument();
    expect(within(sheet).getAllByText(copy.mark.declared)).toHaveLength(2);
    expect(within(sheet).getByText('Poarta închisă.')).toBeInTheDocument();
  });

  it('sends the mark exactly as it was read and then asks to call the client', async () => {
    const visit = buildMarkedInspection();
    const decision = buildVisitDecision({ reason: 'Interfon defect.' });
    const calls = recordCalls('resolve_visit', done, () => {
      server.use(
        visitDecisionsResponse([decision]),
        missedInspectionsResponse([]),
        awaitingInspectionsResponse([
          buildAwaitingInspection({ id: visit.id, number: visit.number, outcome_id: decision.id }),
        ]),
      );
    });
    const { user, sheet } = await openMissed(visit);

    await user.click(within(sheet).getByRole('radio', { name: outcome.clientNoAccess }));
    await user.type(within(sheet).getByLabelText(copy.decision.reason), 'Interfon defect.');
    await user.click(within(sheet).getByRole('button', { name: copy.decision.submit }));

    expect(await within(sheet).findByText(copy.awaiting.callClient)).toBeInTheDocument();
    expect(calls).toEqual([
      {
        p_inspection_id: visit.id,
        p_outcome: 'no_access_client',
        p_access_reported_at: visit.access_reported_at,
        p_reason: 'Interfon defect.',
      },
    ]);
    expect(toast.success).toHaveBeenCalledWith(copy.decision.saved);
    expect(within(sheet).getByRole('button', { name: copy.call.open })).toBeInTheDocument();
  });

  it('does not send without a choice', async () => {
    const calls = recordCalls('resolve_visit', done);
    const { user, sheet } = await openMissed(buildMissedInspection());
    await user.click(within(sheet).getByRole('button', { name: copy.decision.submit }));
    expect(within(sheet).getByText(copy.decision.missing)).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it('asks again before a decision that can cancel the visit for good', async () => {
    const calls = recordCalls('resolve_visit', done);
    const { user, sheet } = await openMissed(
      buildMarkedInspection({
        previous_no_access_at: bucharestDaysFromToday(-9, 10).toISOString(),
      }),
    );
    await user.click(within(sheet).getByRole('radio', { name: outcome.clientNoAccess }));
    expect(within(sheet).getByText(copy.decision.warning.finalIfCounted)).toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: copy.decision.submit }));

    const confirm = await screen.findByRole('alertdialog');
    expect(within(confirm).getByText(copy.decision.confirm.secondTitle)).toBeInTheDocument();
    expect(calls).toHaveLength(0);
    await user.click(within(confirm).getByRole('button', { name: copy.decision.submit }));
    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });
  });

  it('keeps the text and asks to choose again when the inspector changed the mark', async () => {
    recordCalls('resolve_visit', () => refusal('access_report_changed'));
    const { user, sheet } = await openMissed(buildMarkedInspection());
    await user.click(within(sheet).getByRole('radio', { name: outcome.otherNoAccess }));
    await user.type(within(sheet).getByLabelText(copy.decision.reason), 'Poartă blocată.');
    await user.click(within(sheet).getByRole('button', { name: copy.decision.submit }));

    expect(
      await within(sheet).findByText(roCommon.errors.reasons.access_report_changed),
    ).toBeInTheDocument();
    expect(within(sheet).getByLabelText(copy.decision.reason)).toHaveValue('Poartă blocată.');
    expect(within(sheet).getByRole('radio', { name: outcome.otherNoAccess })).not.toBeChecked();
  });

  it('finds out that the decision was saved when the answer was lost', async () => {
    const decision = buildVisitDecision({ outcome: 'we_missed', is_counted: false });
    recordCalls(
      'resolve_visit',
      () => HttpResponse.error(),
      () => {
        server.use(visitDecisionsResponse([decision]));
      },
    );
    const { user, sheet } = await openMissed(buildMissedInspection());
    await user.click(within(sheet).getByRole('radio', { name: outcome.weMissed }));
    await user.click(within(sheet).getByRole('button', { name: copy.decision.submit }));

    expect(await within(sheet).findByText(copy.decision.notCounted)).toBeInTheDocument();
    expect(toast.success).toHaveBeenCalledWith(copy.decision.saved);
  });

  it('checks again without sending twice when nothing could be read', async () => {
    const calls = recordCalls(
      'resolve_visit',
      () => HttpResponse.error(),
      () => {
        server.use(http.post(rpc('admin_visit_outcomes'), () => HttpResponse.error()));
      },
    );
    const { user, sheet } = await openMissed(buildMissedInspection());
    await user.click(within(sheet).getByRole('radio', { name: outcome.weMissed }));
    await user.click(within(sheet).getByRole('button', { name: copy.decision.submit }));
    expect(await within(sheet).findByText(copy.settle.unknown)).toBeInTheDocument();

    server.use(visitDecisionsResponse([buildVisitDecision({ outcome: 'client_declined' })]));
    await user.click(within(sheet).getByRole('button', { name: copy.settle.checkAgain }));
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(copy.decision.decidedElsewhere);
    });
    expect(calls).toHaveLength(1);
  });

  it('does not send when the earlier decisions cannot be read', async () => {
    const calls = recordCalls('resolve_visit', done);
    server.use(http.post(rpc('admin_visit_outcomes'), () => refusal('boom')));
    const { user, sheet } = await openMissed(buildMissedInspection());
    await user.click(within(sheet).getByRole('radio', { name: outcome.weMissed }));
    await user.click(within(sheet).getByRole('button', { name: copy.decision.submit }));
    expect(await within(sheet).findByText(copy.settle.notSent)).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it('sends the delay that the client accepted by phone', async () => {
    const visit = buildMarkedInspection({
      arrived_at: bucharestDaysFromToday(-1, 14, 30).toISOString(),
    });
    const calls = recordCalls('resolve_visit', done);
    const { user, sheet } = await openMissed(visit);
    await user.click(within(sheet).getByRole('radio', { name: outcome.clientNoAccess }));
    expect(within(sheet).getByText(copy.decision.warning.late)).toBeInTheDocument();
    await user.click(within(sheet).getByRole('checkbox', { name: copy.decision.late.accepted }));
    await user.click(within(sheet).getByRole('button', { name: copy.decision.submit }));
    expect(within(sheet).getByText(copy.decision.late.invalid)).toBeInTheDocument();
    expect(calls).toHaveLength(0);

    await user.type(within(sheet).getByLabelText(copy.decision.late.call), '13:50');
    await user.type(within(sheet).getByLabelText(copy.decision.late.start), '14:30');
    expect(within(sheet).queryByText(copy.decision.warning.late)).not.toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: copy.decision.submit }));
    await waitFor(() => {
      expect(calls).toEqual([
        expect.objectContaining({
          p_late_call_at: bucharestDaysFromToday(-1, 13, 50).toISOString(),
          p_late_agreed_start: bucharestDaysFromToday(-1, 14, 30).toISOString(),
        }),
      ]);
    });
  });

  it('removes a wrong mark and keeps the visit to decide on', async () => {
    const visit = buildMarkedInspection();
    const calls = recordCalls('dismiss_no_access_report', done, () => {
      server.use(missedInspectionsResponse([buildMissedInspection({ id: visit.id })]));
    });
    const { user, sheet } = await openMissed(visit);
    await user.click(within(sheet).getByRole('button', { name: copy.dismiss.open }));
    const confirm = await screen.findByRole('alertdialog');
    await user.click(within(confirm).getByRole('button', { name: copy.dismiss.confirm }));

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(copy.dismiss.doneEnded);
    });
    expect(calls).toEqual([{ p_inspection_id: visit.id }]);
    await waitFor(() => {
      expect(
        within(sheet).queryByRole('button', { name: copy.dismiss.open }),
      ).not.toBeInTheDocument();
    });
    expect(within(sheet).getByRole('form', { name: copy.decision.title })).toBeInTheDocument();
  });
});

describe('visits waiting for the client', { timeout: 20_000 }, () => {
  it('counts them at the top and keeps the empty text for when both lists are empty', async () => {
    server.use(
      awaitingInspectionsResponse([
        buildAwaitingInspection(),
        buildAwaitingInspection({
          informed_at: bucharestDaysFromToday(-5, 9).toISOString(),
          is_overdue: true,
        }),
      ]),
    );
    await renderAppRoute('/admin/appointments?tab=missed', { auth: signedInAs('admin') });

    expect(
      await screen.findByRole('button', { name: 'De anunțat: 1 · Fără răspuns: 1' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('region', { name: copy.awaiting.title })).toBeInTheDocument();
    expect(screen.queryByText(copy.missed.empty.title)).not.toBeInTheDocument();
    expect(
      screen.getByRole('tab', { name: new RegExp(`${copy.tabs.missed}\\s*2`) }),
    ).toBeInTheDocument();
  });

  it('shows its own error next to the other list', async () => {
    server.use(
      missedInspectionsResponse([buildMissedInspection()]),
      http.post(rpc('admin_awaiting_inspections'), () => refusal('boom')),
    );
    await renderAppRoute('/admin/appointments?tab=missed', { auth: signedInAs('admin') });
    expect(await screen.findByText(copy.awaiting.error)).toBeInTheDocument();
    expect(screen.getByText(/Strada Memorandului 9/)).toBeInTheDocument();
  });

  it('records the call to the client', async () => {
    const { visit, decision } = awaitingPair();
    const calls = recordCalls('record_client_call', done, () => {
      server.use(visitDecisionsResponse([{ ...decision, informed_at: new Date().toISOString() }]));
    });
    const { user, sheet } = await openAwaiting(visit, decision);
    await user.click(await within(sheet).findByRole('button', { name: copy.call.open }));
    const confirm = await screen.findByRole('alertdialog');
    await user.click(within(confirm).getByRole('button', { name: copy.call.confirm }));

    await waitFor(() => {
      expect(within(sheet).queryByText(copy.awaiting.callClient)).not.toBeInTheDocument();
    });
    expect(calls).toEqual([{ p_outcome_id: decision.id }]);
  });

  it('corrects a decision only with a new reason', async () => {
    const { visit, decision } = awaitingPair();
    const calls = recordCalls('correct_visit_outcome', done);
    const { user, sheet } = await openAwaiting(visit, { ...decision, reason: 'Primul motiv.' });
    await user.click(await within(sheet).findByRole('button', { name: copy.decision.correct }));
    expect(within(sheet).getByText(/Primul motiv\./)).toBeInTheDocument();
    await user.click(within(sheet).getByRole('radio', { name: outcome.otherNoAccess }));
    const submit = within(sheet).getByRole('button', { name: copy.decision.correctSubmit });
    await user.click(submit);
    expect(within(sheet).getByText(copy.decision.reasonMissing)).toBeInTheDocument();
    expect(calls).toHaveLength(0);

    await user.type(within(sheet).getByLabelText(copy.decision.correctReason), 'Interfon defect.');
    await user.click(submit);
    await waitFor(() => {
      expect(calls).toEqual([
        {
          p_outcome_id: decision.id,
          p_outcome: 'no_access_other',
          p_reason: 'Interfon defect.',
        },
      ]);
    });
  });

  it('moves the visit to the day chosen by phone', async () => {
    const { visit, decision } = awaitingPair();
    const start = bucharestDaysFromToday(1, 9, 30).toISOString();
    server.use(slotsResponse([{ starts_at: start, working: 1, free: 1 }]));
    const calls = recordCalls('reschedule_inspection', done, () => {
      server.use(awaitingInspectionsResponse([]));
    });
    const { user, sheet } = await openAwaiting(visit, decision);
    await user.click(await within(sheet).findByRole('button', { name: copy.awaiting.move }));
    await user.click(
      await within(sheet).findByRole('button', {
        name: new RegExp(ro.booking.date.firstFree.split('{{')[0] ?? ''),
      }),
    );
    await user.click(
      within(sheet).getByRole('button', { name: ro.appointments.reschedule.confirm }),
    );
    await waitFor(() => {
      expect(calls).toEqual([{ p_inspection_id: visit.id, p_starts_at: start, p_as_admin: true }]);
    });
    expect(await within(sheet).findByText(copy.awaiting.movedUnassigned)).toBeInTheDocument();
    expect(within(sheet).getByText(/09:30–11:30/u)).toBeInTheDocument();
    expect(within(sheet).getByText(copy.phone.noInspector)).toBeInTheDocument();
  });

  it('cancels without a reason only after the deadline passed', async () => {
    const { visit, decision } = awaitingPair({
      informed_at: bucharestDaysFromToday(-5, 9).toISOString(),
      is_overdue: true,
    });
    const calls = recordCalls('cancel_inspection', done, () => {
      server.use(awaitingInspectionsResponse([]));
    });
    const { user, sheet } = await openAwaiting(visit, decision);
    await user.click(await within(sheet).findByRole('button', { name: copy.drawer.cancel }));
    const confirm = await screen.findByRole('alertdialog');
    expect(within(confirm).queryByRole('radio')).not.toBeInTheDocument();
    await user.click(within(confirm).getByRole('button', { name: ro.appointments.cancel.confirm }));
    await waitFor(() => {
      expect(calls).toEqual([{ p_inspection_id: visit.id }]);
    });
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(ro.appointments.cancel.done);
    });
  });
});

describe('data that changes while the form is open', { timeout: 20_000 }, () => {
  it('asks to choose again when a mark appears', async () => {
    const calls = recordCalls('resolve_visit', done);
    const visit = buildMissedInspection();
    const { user, reread, sheet } = await openMissed(visit);
    await user.click(within(sheet).getByRole('radio', { name: outcome.clientNoAccess }));
    await user.type(within(sheet).getByLabelText(copy.decision.reason), 'Interfon defect.');
    server.use(missedInspectionsResponse([buildMarkedInspection({ id: visit.id })]));
    await reread();

    expect(await within(sheet).findByText(copy.decision.dataChanged)).toBeInTheDocument();
    expect(within(sheet).getByRole('radio', { name: outcome.clientNoAccess })).not.toBeChecked();
    expect(within(sheet).getByLabelText(copy.decision.reason)).toHaveValue('Interfon defect.');
    await user.click(within(sheet).getByRole('button', { name: copy.decision.submit }));
    expect(within(sheet).getByText(copy.decision.missing)).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it('asks to choose again when a mark is removed', async () => {
    const visit = buildMarkedInspection();
    const { user, reread, sheet } = await openMissed(visit);
    await user.click(within(sheet).getByRole('radio', { name: outcome.otherNoAccess }));
    server.use(missedInspectionsResponse([buildMissedInspection({ id: visit.id })]));
    await reread();

    expect(await within(sheet).findByText(copy.decision.dataChanged)).toBeInTheDocument();
    expect(within(sheet).getByRole('radio', { name: outcome.otherNoAccess })).not.toBeChecked();
    expect(
      within(sheet).queryByRole('button', { name: copy.dismiss.open }),
    ).not.toBeInTheDocument();
  });

  it('keeps the text when the visit leaves the list', async () => {
    const { user, reread, sheet } = await openMissed(buildMarkedInspection());
    await user.type(within(sheet).getByLabelText(copy.decision.reason), 'Interfon defect.');
    server.use(missedInspectionsResponse([]));
    await reread();

    expect(await within(sheet).findByText(copy.decision.gone)).toBeInTheDocument();
    expect(within(sheet).getByLabelText(copy.decision.keptReason)).toHaveValue('Interfon defect.');
    expect(
      within(sheet).queryByRole('button', { name: copy.decision.submit }),
    ).not.toBeInTheDocument();
  });

  it('does not overwrite the correction of someone else', async () => {
    const { visit, decision } = awaitingPair();
    const calls = recordCalls('correct_visit_outcome', done);
    const { user, reread, sheet } = await openAwaiting(visit, decision);
    await user.click(await within(sheet).findByRole('button', { name: copy.decision.correct }));
    await user.type(within(sheet).getByLabelText(copy.decision.correctReason), 'Al meu.');
    server.use(
      visitDecisionsResponse([
        { ...decision, outcome: 'we_missed', is_counted: false, reason: 'Al colegului.' },
      ]),
    );
    await reread();

    expect(await within(sheet).findByText(copy.decision.dataChanged)).toBeInTheDocument();
    expect(within(sheet).getByLabelText(copy.decision.correctReason)).toHaveValue('Al meu.');
    await user.click(within(sheet).getByRole('button', { name: copy.decision.correctSubmit }));
    expect(within(sheet).getByText(copy.decision.missing)).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it('says that someone else already decided, without sending', async () => {
    const calls = recordCalls('resolve_visit', done);
    const { user, sheet } = await openMissed(buildMissedInspection());
    await user.click(within(sheet).getByRole('radio', { name: outcome.weMissed }));
    server.use(visitDecisionsResponse([buildVisitDecision()]));
    await user.click(within(sheet).getByRole('button', { name: copy.decision.submit }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(copy.decision.decidedElsewhere);
    });
    expect(calls).toHaveLength(0);
  });
});

describe('checking again after a lost answer', { timeout: 20_000 }, () => {
  it('does not record the call twice', async () => {
    const { visit, decision } = awaitingPair();
    const calls = recordCalls(
      'record_client_call',
      () => HttpResponse.error(),
      () => {
        server.use(http.post(rpc('admin_visit_outcomes'), () => HttpResponse.error()));
      },
    );
    const { user, sheet } = await openAwaiting(visit, decision);
    await user.click(await within(sheet).findByRole('button', { name: copy.call.open }));
    const confirm = await screen.findByRole('alertdialog');
    expect(within(confirm).getByText(copy.call.textCounted)).toBeInTheDocument();
    await user.click(within(confirm).getByRole('button', { name: copy.call.confirm }));
    expect(await within(confirm).findByText(copy.settle.unknown)).toBeInTheDocument();

    server.use(visitDecisionsResponse([{ ...decision, informed_at: new Date().toISOString() }]));
    await user.click(within(confirm).getByRole('button', { name: copy.settle.checkAgain }));
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(copy.call.done);
    });
    expect(calls).toHaveLength(1);
  });

  it('does not remove the mark twice', async () => {
    const visit = buildMarkedInspection();
    const calls = recordCalls(
      'dismiss_no_access_report',
      () => HttpResponse.error(),
      () => {
        server.use(http.post(rpc('admin_missed_inspections'), () => HttpResponse.error()));
      },
    );
    const { user, sheet } = await openMissed(visit);
    await user.click(within(sheet).getByRole('button', { name: copy.dismiss.open }));
    const confirm = await screen.findByRole('alertdialog');
    await user.click(within(confirm).getByRole('button', { name: copy.dismiss.confirm }));
    expect(await within(confirm).findByText(copy.settle.unknown)).toBeInTheDocument();

    server.use(missedInspectionsResponse([buildMissedInspection({ id: visit.id })]));
    await user.click(within(confirm).getByRole('button', { name: copy.settle.checkAgain }));
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(copy.dismiss.doneEnded);
    });
    expect(calls).toHaveLength(1);
  });

  it('recognises our own cancellation once it can read again', async () => {
    const inspection = buildAdminInspection();
    server.use(adminInspectionsResponse([inspection]));
    const calls = recordCalls(
      'resolve_visit',
      () => HttpResponse.error(),
      () => {
        server.use(http.post(rpc('admin_visit_outcomes'), () => HttpResponse.error()));
      },
    );
    const { user } = await renderAppRoute(
      `/admin/appointments?date=${bucharestDay(new Date(inspection.starts_at))}&sheet=${inspection.id}`,
      { auth: signedInAs('admin') },
    );
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: copy.drawer.cancel }),
    );
    const confirm = await screen.findByRole('alertdialog');
    await user.click(within(confirm).getByRole('radio', { name: copy.cancel.by.us }));
    await user.click(within(confirm).getByRole('button', { name: copy.cancel.oursConfirm }));
    expect(await within(confirm).findByText(copy.settle.unknown)).toBeInTheDocument();

    server.use(
      visitDecisionsResponse([
        buildVisitDecision({ outcome: 'we_cannot_come', is_counted: false }),
      ]),
      visitStateResponse('awaiting_reschedule'),
    );
    await user.click(within(confirm).getByRole('button', { name: copy.settle.checkAgain }));
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(copy.cancel.oursDone);
    });
    expect(calls).toHaveLength(1);
  });
});

describe('a visit decided from the calendar', { timeout: 20_000 }, () => {
  async function openCalendar(dayOffset = -1) {
    const inspection = buildAdminInspection({
      starts_at: bucharestDaysFromToday(dayOffset, 14).toISOString(),
      ends_at: bucharestDaysFromToday(dayOffset, 16).toISOString(),
    });
    server.use(
      adminInspectionsResponse([inspection]),
      visitStateResponse('inspector_assigned', null, inspection.starts_at),
      missedInspectionsResponse(
        dayOffset < 0
          ? [
              buildMissedInspection({
                id: inspection.id,
                starts_at: inspection.starts_at,
                ends_at: inspection.ends_at,
              }),
            ]
          : [],
      ),
    );
    const { user, queryClient } = await renderAppRoute(
      `/admin/appointments?date=${bucharestDay(new Date(inspection.starts_at))}&sheet=${inspection.id}`,
      { auth: signedInAs('admin') },
    );
    const sheet = await screen.findByRole('dialog');
    const reread = () => act(() => queryClient.invalidateQueries());
    return { inspection, user, sheet, reread };
  }

  async function openForm() {
    const calendar = await openCalendar();
    const { user, sheet } = calendar;
    await user.click(within(sheet).getByRole('button', { name: copy.missed.open }));
    await user.click(within(sheet).getByRole('radio', { name: outcome.weMissed }));
    await user.type(within(sheet).getByLabelText(copy.decision.reason), 'Blocaj în trafic.');
    return calendar;
  }

  function leaveLists(decision: VisitDecision) {
    server.use(
      adminInspectionsResponse([]),
      missedInspectionsResponse([]),
      visitStateResponse('awaiting_reschedule'),
      visitDecisionsResponse([decision]),
    );
  }

  const ours = () => buildVisitDecision({ outcome: 'we_missed', is_counted: false });

  it('shows the saved decision and nothing about a lost choice', async () => {
    const { user, sheet, reread } = await openForm();
    recordCalls('resolve_visit', done, () => {
      leaveLists(ours());
    });
    await user.click(within(sheet).getByRole('button', { name: copy.decision.submit }));
    expect(await within(sheet).findByText(copy.awaiting.callClient)).toBeInTheDocument();
    await reread();
    expect(within(sheet).getByText(copy.awaiting.callClient)).toBeInTheDocument();
    expect(within(sheet).queryByText(copy.decision.gone)).not.toBeInTheDocument();
  });

  it('stays open after a lost answer until it can check again', async () => {
    const { user, sheet, reread } = await openForm();
    const calls = recordCalls(
      'resolve_visit',
      () => HttpResponse.error(),
      () => {
        leaveLists(ours());
        server.use(http.post(rpc('admin_visit_outcomes'), () => HttpResponse.error()));
      },
    );
    await user.click(within(sheet).getByRole('button', { name: copy.decision.submit }));
    expect(await within(sheet).findByText(copy.settle.unknown)).toBeInTheDocument();
    await reread();
    expect(within(sheet).getByText(copy.settle.unknown)).toBeInTheDocument();

    server.use(visitDecisionsResponse([ours()]));
    await user.click(within(sheet).getByRole('button', { name: copy.settle.checkAgain }));
    expect(await within(sheet).findByText(copy.awaiting.callClient)).toBeInTheDocument();
    expect(calls).toHaveLength(1);
  });

  it('keeps the text when someone else decided meanwhile', async () => {
    const { sheet, reread } = await openForm();
    leaveLists(ours());
    await reread();
    expect(await within(sheet).findByText(copy.decision.gone)).toBeInTheDocument();
    expect(within(sheet).getByLabelText(copy.decision.keptReason)).toHaveValue('Blocaj în trafic.');
    expect(await within(sheet).findByText(copy.awaiting.callClient)).toBeInTheDocument();
  });

  it('keeps the form when the visit only left the list on screen', async () => {
    const { inspection, sheet, reread } = await openForm();
    server.use(
      adminInspectionsResponse([]),
      visitStateResponse('inspector_assigned', null, inspection.starts_at),
    );
    await reread();
    expect(within(sheet).queryByText(copy.decision.gone)).not.toBeInTheDocument();
    expect(within(sheet).getByRole('radio', { name: outcome.weMissed })).toBeChecked();
  });

  it('keeps our own cancellation open until it can check again', async () => {
    const { user, sheet, reread } = await openCalendar(1);
    const decision = buildVisitDecision({ outcome: 'we_cannot_come', is_counted: false });
    const calls = recordCalls(
      'resolve_visit',
      () => HttpResponse.error(),
      () => {
        leaveLists(decision);
        server.use(http.post(rpc('admin_visit_outcomes'), () => HttpResponse.error()));
      },
    );
    await user.click(within(sheet).getByRole('button', { name: copy.drawer.cancel }));
    const confirm = await screen.findByRole('alertdialog');
    await user.click(within(confirm).getByRole('radio', { name: copy.cancel.by.us }));
    await user.click(within(confirm).getByRole('button', { name: copy.cancel.oursConfirm }));
    expect(await within(confirm).findByText(copy.settle.unknown)).toBeInTheDocument();
    await reread();
    expect(within(confirm).getByText(copy.settle.unknown)).toBeInTheDocument();

    server.use(visitDecisionsResponse([decision]));
    await user.click(within(confirm).getByRole('button', { name: copy.settle.checkAgain }));
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(copy.cancel.oursDone);
    });
    expect(calls).toHaveLength(1);
  });
});

it('checks a removed mark after the list was read again', { timeout: 20_000 }, async () => {
  const visit = buildMarkedInspection({
    starts_at: bucharestDaysFromToday(1, 14).toISOString(),
    ends_at: bucharestDaysFromToday(1, 16).toISOString(),
  });
  const calls = recordCalls(
    'dismiss_no_access_report',
    () => HttpResponse.error(),
    () => {
      server.use(http.post(rpc('admin_missed_inspections'), () => HttpResponse.error()));
    },
  );
  const { user, sheet, reread } = await openMissed(visit);
  await user.click(within(sheet).getByRole('button', { name: copy.dismiss.open }));
  const confirm = await screen.findByRole('alertdialog');
  await user.click(within(confirm).getByRole('button', { name: copy.dismiss.confirm }));
  expect(await within(confirm).findByText(copy.settle.unknown)).toBeInTheDocument();
  server.use(missedInspectionsResponse([]), visitStateResponse('inspector_assigned'));
  await reread();
  expect(screen.queryByText(copy.decision.gone)).not.toBeInTheDocument();
  await user.click(within(confirm).getByRole('button', { name: copy.settle.checkAgain }));
  await waitFor(() => {
    expect(toast.success).toHaveBeenCalledWith(copy.dismiss.doneRunning);
  });
  expect(calls).toHaveLength(1);
});

describe('marked visits in the calendar', { timeout: 20_000 }, () => {
  it('asks for the decision instead of offering to move or cancel', async () => {
    const inspection = buildAdminInspection({ status: 'inspector_assigned' });
    server.use(
      adminInspectionsResponse([inspection]),
      missedInspectionsResponse([
        buildMarkedInspection({
          id: inspection.id,
          starts_at: inspection.starts_at,
          ends_at: inspection.ends_at,
        }),
      ]),
    );
    const { user } = await renderAppRoute(
      `/admin/appointments?date=${bucharestDay(new Date(inspection.starts_at))}&sheet=${inspection.id}`,
      { auth: signedInAs('admin') },
    );
    const drawer = await screen.findByRole('dialog');
    expect(await within(drawer).findByText(copy.mark.decideFirst)).toBeInTheDocument();
    expect(
      within(drawer).queryByRole('button', { name: copy.drawer.cancel }),
    ).not.toBeInTheDocument();
    await user.click(within(drawer).getByRole('button', { name: copy.mark.decide }));
    expect(await screen.findByRole('radio', { name: outcome.weCannotCome })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: copy.dismiss.open })).toBeInTheDocument();
  });

  it('asks who cancels and lets the client choose another day when it is us', async () => {
    const inspection = buildAdminInspection();
    server.use(adminInspectionsResponse([inspection]));
    const calls = recordCalls('resolve_visit', done);
    const cancels = recordCalls('cancel_inspection', done);
    const { user } = await renderAppRoute(
      `/admin/appointments?date=${bucharestDay(new Date(inspection.starts_at))}&sheet=${inspection.id}`,
      { auth: signedInAs('admin') },
    );
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: copy.drawer.cancel }),
    );
    const confirm = await screen.findByRole('alertdialog');
    await user.click(within(confirm).getByRole('radio', { name: copy.cancel.by.us }));
    await user.click(within(confirm).getByRole('button', { name: copy.cancel.oursConfirm }));

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(copy.cancel.oursDone);
    });
    expect(calls).toEqual([{ p_inspection_id: inspection.id, p_outcome: 'we_cannot_come' }]);
    expect(cancels).toHaveLength(0);
  });

  it('does not cancel a visit that was marked meanwhile', async () => {
    const inspection = buildAdminInspection();
    server.use(adminInspectionsResponse([inspection]));
    const cancels = recordCalls('cancel_inspection', done);
    const { user } = await renderAppRoute(
      `/admin/appointments?date=${bucharestDay(new Date(inspection.starts_at))}&sheet=${inspection.id}`,
      { auth: signedInAs('admin') },
    );
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: copy.drawer.cancel }),
    );
    const confirm = await screen.findByRole('alertdialog');
    await user.click(within(confirm).getByRole('radio', { name: copy.cancel.by.client }));
    await user.type(within(confirm).getByLabelText(copy.cancel.reason), 'Dublură.');
    server.use(missedInspectionsResponse([buildMarkedInspection({ id: inspection.id })]));
    await user.click(within(confirm).getByRole('button', { name: ro.appointments.cancel.confirm }));
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(roCommon.errors.reasons.visit_marked);
    });
    expect(cancels).toHaveLength(0);
  });
});

it('opens the decision from a cancelled visit', { timeout: 20_000 }, async () => {
  server.use(
    cancelledInspectionsResponse([buildCancelledInspection({ cancel_code: 'no_access' })]),
    visitDecisionsResponse([buildVisitDecision()]),
  );
  const { user } = await renderAppRoute('/admin/appointments?tab=cancelled', {
    auth: signedInAs('admin'),
  });
  const list = await screen.findByRole('list', { name: copy.tabs.cancelled });
  expect(within(list).getByText(copy.cancelCode.no_access)).toBeInTheDocument();
  await user.click(within(list).getAllByRole('button')[0] ?? list);
  expect(await within(list).findByRole('button', { name: copy.call.open })).toBeInTheDocument();
  expect(within(list).getByRole('button', { name: copy.decision.correct })).toBeInTheDocument();
});
