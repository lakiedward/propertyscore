import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { toast } from 'sonner';
import { z } from 'zod';
import common from '@/i18n/locales/ro/common.json';
import ro from '@/i18n/locales/ro/fieldInspection.json';
import { signedInAs } from '@/test/factories/auth';
import { buildWorkspaceInspection } from '@/test/factories/field-inspection';
import { workspaceHandlers, workspaceSections } from '@/test/msw/handlers/field-inspection';
import { postgrestErrorResponse } from '@/test/msw/postgrest-error';
import { server } from '@/test/msw/server';
import { supabaseUrl } from '@/test/msw/supabase-url';
import { renderAppRoute } from '@/test/render';
import type { WorkspaceInspection } from '../field-inspection.types';
import { NO_ACCESS_REASONS, type NoAccessReason } from '../no-access.types';

const reportSchema = z.object({ p_reason: z.enum(NO_ACCESS_REASONS) });

const rpc = (name: string) => supabaseUrl(`/rest/v1/rpc/${name}`);

const VISIT = buildWorkspaceInspection();
const DURING_VISIT = '2026-11-24T08:00:00.000Z';
const texts = ro.noAccess;

type VisitServer = {
  inspection: WorkspaceInspection;
  isReadable: boolean;
  reports: unknown[];
  arrivals: number;
  calls: number;
};

function visitServer(overrides: Partial<WorkspaceInspection> = {}): VisitServer {
  const state: VisitServer = {
    inspection: { ...VISIT, ...overrides },
    isReadable: true,
    reports: [],
    arrivals: 0,
    calls: 0,
  };
  server.use(
    http.post(rpc('inspector_workspace'), () =>
      state.isReadable ? HttpResponse.json([state.inspection]) : HttpResponse.error(),
    ),
    http.post(rpc('record_inspection_arrival'), () => {
      state.arrivals += 1;
      const at = new Date().toISOString();
      state.inspection = { ...state.inspection, arrival_recorded_at: at, arrived_at: at };
      return HttpResponse.json(at);
    }),
    http.post(rpc('record_inspection_call'), () => {
      state.calls += 1;
      saveCall(state);
      return HttpResponse.json(state.inspection.call_times);
    }),
    http.post(rpc('report_no_access'), async ({ request }) => {
      const body: unknown = await request.json();
      state.reports.push(body);
      saveReport(state, reportSchema.parse(body).p_reason);
      return new HttpResponse(null, { status: 204 });
    }),
    http.post(rpc('withdraw_no_access_report'), () => {
      state.inspection = { ...state.inspection, access_reported_at: null, access_reason: null };
      return new HttpResponse(null, { status: 204 });
    }),
    ...workspaceHandlers({ inspection: state.inspection }),
  );
  return state;
}

function saveCall(state: VisitServer) {
  state.inspection = {
    ...state.inspection,
    call_times: [...(state.inspection.call_times ?? []), new Date().toISOString()],
  };
}

function saveReport(state: VisitServer, reason: NoAccessReason) {
  state.inspection = {
    ...state.inspection,
    access_reported_at: new Date().toISOString(),
    access_reason: reason,
  };
}

async function openVisit() {
  const view = await renderAppRoute(`/field/inspections/${VISIT.id}`, {
    auth: signedInAs('inspector'),
  });
  await screen.findByRole('heading', { name: ro.refuse.title });
  return { ...view, user: userEvent.setup() };
}

const button = (name: string) => screen.getByRole('button', { name });

async function openDialog(user: UserEvent) {
  await user.click(button(texts.open));
  return screen.findByRole('alertdialog', { name: texts.open });
}

function choose(user: UserEvent, dialog: HTMLElement, reason: keyof typeof texts.reason) {
  return user.click(within(dialog).getByRole('radio', { name: texts.reason[reason] }));
}

function setArrival(dialog: HTMLElement, time: string) {
  fireEvent.change(within(dialog).getByLabelText(texts.arrivalLabel), { target: { value: time } });
}

const at = (template: string, times: string) => template.replace(/\{\{times?\}\}/u, times);

describe('when the inspector cannot start', { timeout: 20_000 }, () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(DURING_VISIT));
    vi.spyOn(toast, 'success');
    vi.spyOn(toast, 'error');
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('arrival and calls', () => {
    it('shows the times the server kept', async () => {
      const state = visitServer();
      const { user } = await openVisit();
      await user.click(button(texts.arrived));

      expect(await screen.findByText(at(texts.arrivedAt, '10:00'))).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: texts.arrived })).not.toBeInTheDocument();
      await user.click(button(texts.called));
      expect(await screen.findByText(at(texts.calledAt, '10:00'))).toBeInTheDocument();
      expect([state.arrivals, state.calls]).toEqual([1, 1]);
      expect(screen.queryByText(new RegExp(texts.unsent, 'u'))).not.toBeInTheDocument();
    });

    it('keeps unsent times on the screen and sends them with the report', async () => {
      const state = visitServer();
      server.use(
        http.post(rpc('record_inspection_arrival'), () => HttpResponse.error()),
        http.post(rpc('record_inspection_call'), () => HttpResponse.error()),
      );
      const { user } = await openVisit();
      await user.click(button(texts.arrived));
      await waitFor(() => {
        expect(button(texts.called)).toBeEnabled();
      });
      await user.click(button(texts.called));
      await waitFor(() => {
        expect(screen.getAllByText(new RegExp(texts.unsent, 'u'))).toHaveLength(2);
      });

      vi.setSystemTime(new Date('2026-11-24T08:16:00.000Z'));
      const dialog = await openDialog(user);
      await choose(user, dialog, 'nobody_answers');
      const confirm = within(dialog).getByRole('button', { name: texts.confirm });
      await waitFor(
        () => {
          expect(confirm).toBeEnabled();
        },
        { timeout: 8_000 },
      );
      await user.click(confirm);

      expect(await screen.findByText(ro.mark.noAccess)).toBeInTheDocument();
      expect(state.reports).toEqual([
        expect.objectContaining({
          p_arrived_at: expect.stringMatching(/^2026-11-24T08:00/u) as unknown,
          p_call_times: [expect.stringMatching(/^2026-11-24T08:00/u)],
        }),
      ]);
    });

    it('counts a call once when only the answer was lost', async () => {
      const state = visitServer();
      server.use(
        http.post(rpc('record_inspection_call'), () => {
          saveCall(state);
          return HttpResponse.error();
        }),
      );
      const { user } = await openVisit();
      await user.click(button(texts.called));

      expect(await screen.findByText(at(texts.calledAt, '10:00'))).toBeInTheDocument();
      expect(screen.queryByText(new RegExp(texts.unsent, 'u'))).not.toBeInTheDocument();
    });

    it('keeps a call made without signal when the next one is saved', async () => {
      const state = visitServer({ arrived_at: '2026-11-24T07:45:00.000Z' });
      const { user } = await openVisit();
      state.isReadable = false;
      server.use(
        http.post(rpc('record_inspection_call'), () => HttpResponse.error(), { once: true }),
      );
      await user.click(button(texts.called));
      expect(await screen.findByText(texts.unsentHint)).toBeInTheDocument();

      state.isReadable = true;
      vi.setSystemTime(new Date('2026-11-24T08:01:00.000Z'));
      await waitFor(() => {
        expect(button(texts.called)).toBeEnabled();
      });
      await user.click(button(texts.called));
      expect(await screen.findByText(at(texts.calledAt, '10:00, 10:01'))).toBeInTheDocument();

      const dialog = await openDialog(user);
      await choose(user, dialog, 'nobody_answers');
      expect(within(dialog).queryByText(texts.fewCalls)).not.toBeInTheDocument();
      await user.click(within(dialog).getByRole('button', { name: texts.confirm }));
      await waitFor(() => {
        expect(state.reports).toEqual([
          expect.objectContaining({
            p_call_times: [expect.stringMatching(/^2026-11-24T08:00/u)],
          }),
        ]);
      });
    });

    it('keeps the first call when only the answer of the second is lost', async () => {
      const state = visitServer();
      const { user } = await openVisit();
      state.isReadable = false;
      server.use(http.post(rpc('record_inspection_call'), () => HttpResponse.error()));
      await user.click(button(texts.called));
      expect(await screen.findByText(texts.unsentHint)).toBeInTheDocument();

      state.isReadable = true;
      server.use(
        http.post(rpc('record_inspection_call'), () => {
          saveCall(state);
          return HttpResponse.error();
        }),
      );
      vi.setSystemTime(new Date('2026-11-24T08:01:00.000Z'));
      await waitFor(() => {
        expect(button(texts.called)).toBeEnabled();
      });
      await user.click(button(texts.called));
      expect(await screen.findByText(at(texts.calledAt, '10:00, 10:01'))).toBeInTheDocument();
      expect(screen.getByText(texts.unsentHint)).toBeInTheDocument();
    });

    it('keeps a second call that never left after a first one with a lost answer', async () => {
      const state = visitServer();
      const { user } = await openVisit();
      server.use(
        http.post(rpc('record_inspection_call'), () => {
          saveCall(state);
          state.isReadable = false;
          return HttpResponse.error();
        }),
      );
      await user.click(button(texts.called));
      expect(await screen.findByText(texts.unsentHint)).toBeInTheDocument();

      state.isReadable = true;
      server.use(http.post(rpc('record_inspection_call'), () => HttpResponse.error()));
      vi.setSystemTime(new Date('2026-11-24T08:01:00.000Z'));
      await waitFor(() => {
        expect(button(texts.called)).toBeEnabled();
      });
      await user.click(button(texts.called));
      expect(await screen.findByText(at(texts.calledAt, '10:00, 10:01'))).toBeInTheDocument();
      expect(screen.getByText(texts.unsentHint)).toBeInTheDocument();
      expect(state.inspection.call_times).toHaveLength(1);
    });

    it('drops the notes when the visit moves', async () => {
      const state = visitServer();
      const { user } = await openVisit();
      await user.click(button(texts.arrived));
      await screen.findByText(at(texts.arrivedAt, '10:00'));
      state.inspection = {
        ...VISIT,
        starts_at: '2026-11-24T09:00:00.000Z',
        ends_at: '2026-11-24T11:00:00.000Z',
      };
      const dialog = await openDialog(user);
      await choose(user, dialog, 'unsafe');
      await user.click(within(dialog).getByRole('button', { name: texts.confirmNotHeld }));

      expect(await screen.findByText(/^Vizita s-a mutat pe .*11:00/u)).toBeInTheDocument();
      expect(screen.queryByText(at(texts.arrivedAt, '10:00'))).not.toBeInTheDocument();
      expect(state.reports).toHaveLength(0);
    });
  });

  describe('the report', () => {
    it('asks for the reason, who said it and the arrival', async () => {
      const state = visitServer();
      const { user } = await openVisit();
      const dialog = await openDialog(user);
      await user.click(within(dialog).getByRole('button', { name: texts.confirm }));

      expect(within(dialog).getAllByText(texts.reasonMissing)).toHaveLength(2);
      expect(within(dialog).getByText(texts.arrivalMissing)).toBeInTheDocument();
      expect(
        within(dialog).getByRole('radio', { name: texts.reason.nobody_answers }),
      ).toHaveFocus();
      await choose(user, dialog, 'told_cancelled');
      await user.click(within(dialog).getByRole('button', { name: texts.confirmNotHeld }));
      expect(within(dialog).getAllByText(texts.toldByMissing)).toHaveLength(2);
      expect(within(dialog).getByRole('radio', { name: texts.told.client })).toHaveFocus();
      await user.click(within(dialog).getByRole('radio', { name: texts.told.client }));
      await user.click(within(dialog).getByRole('button', { name: texts.confirmNotHeld }));
      expect(within(dialog).getAllByText(texts.arrivalMissing)).toHaveLength(2);
      expect(within(dialog).getByLabelText(texts.arrivalLabel)).toHaveFocus();
      setArrival(dialog, '10:30');
      expect(within(dialog).getAllByText(texts.future)).toHaveLength(2);
      expect(state.reports).toHaveLength(0);

      setArrival(dialog, '09:50');
      await user.click(within(dialog).getByRole('radio', { name: texts.told.client }));
      await user.type(within(dialog).getByLabelText(ro.refuse.note), ' A sunat la poartă. ');
      await user.click(within(dialog).getByRole('button', { name: texts.confirmNotHeld }));

      expect(await screen.findByText(ro.mark.notHeld)).toBeInTheDocument();
      expect(state.reports).toEqual([
        {
          p_inspection_id: VISIT.id,
          p_reason: 'told_cancelled',
          p_told_by: 'client',
          p_arrived_at: '2026-11-24T07:50:00.000Z',
          p_call_times: [],
          p_note: 'A sunat la poartă.',
        },
      ]);
    });

    it('makes the inspector wait fifteen minutes, except when nobody has to', async () => {
      visitServer({ arrived_at: '2026-11-24T07:50:00.000Z' });
      const { user } = await openVisit();
      const dialog = await openDialog(user);
      await choose(user, dialog, 'nobody_answers');

      expect(within(dialog).getByText(texts.wait.replace('{{minutes}}', '5'))).toBeInTheDocument();
      expect(within(dialog).getByRole('button', { name: texts.confirm })).toBeDisabled();
      expect(within(dialog).getByText(texts.fewCalls)).toBeInTheDocument();

      await choose(user, dialog, 'entry_refused');
      expect(within(dialog).getByRole('button', { name: texts.confirm })).toBeEnabled();
      expect(within(dialog).queryByText(texts.fewCalls)).not.toBeInTheDocument();
    });

    it('does not send without signal and keeps what was written', async () => {
      const state = visitServer({ arrived_at: '2026-11-24T07:30:00.000Z' });
      const { user } = await openVisit();
      const dialog = await openDialog(user);
      await choose(user, dialog, 'unsafe');
      await user.type(within(dialog).getByLabelText(ro.refuse.note), 'Câine liber');
      state.isReadable = false;
      await user.click(within(dialog).getByRole('button', { name: texts.confirmNotHeld }));

      expect(await within(dialog).findByText(texts.notSent)).toBeInTheDocument();
      expect(within(dialog).getByLabelText(ro.refuse.note)).toHaveValue('Câine liber');
      expect(state.reports).toHaveLength(0);
    });

    it('says it is unsure after a lost answer and does not send twice', async () => {
      const state = visitServer({ arrived_at: '2026-11-24T07:30:00.000Z' });
      server.use(
        http.post(rpc('report_no_access'), () => {
          state.reports.push('sent');
          saveReport(state, 'unsafe');
          state.isReadable = false;
          return HttpResponse.error();
        }),
      );
      const { user } = await openVisit();
      const dialog = await openDialog(user);
      await choose(user, dialog, 'unsafe');
      await user.click(within(dialog).getByRole('button', { name: texts.confirmNotHeld }));

      expect(await within(dialog).findByText(texts.unknown)).toBeInTheDocument();
      expect(within(dialog).getByRole('radio', { name: texts.reason.unsafe })).toBeDisabled();
      state.isReadable = true;
      await user.click(within(dialog).getByRole('button', { name: common.actions.retry }));

      expect(await screen.findByText(ro.mark.notHeld)).toBeInTheDocument();
      expect(state.reports).toEqual(['sent']);
    });

    it('shows why the server refused', async () => {
      visitServer({ arrived_at: '2026-11-24T07:30:00.000Z' });
      server.use(
        http.post(rpc('report_no_access'), () =>
          postgrestErrorResponse('P0001', 'access_wait_not_over', 400),
        ),
      );
      const { user } = await openVisit();
      const dialog = await openDialog(user);
      await choose(user, dialog, 'nobody_answers');
      await user.click(within(dialog).getByRole('button', { name: texts.confirm }));

      expect(
        await within(dialog).findByText(common.errors.reasons.access_wait_not_over),
      ).toBeInTheDocument();
    });

    it('stays closed before the visit day', async () => {
      vi.setSystemTime(new Date('2026-11-23T08:00:00.000Z'));
      visitServer();
      await openVisit();

      expect(button(texts.open)).toBeDisabled();
      expect(screen.queryByRole('button', { name: texts.arrived })).not.toBeInTheDocument();
      expect(screen.getByText(/^De la .* poți nota aici/u)).toBeInTheDocument();
    });

    it('is no longer offered after the visit day', async () => {
      vi.setSystemTime(new Date('2026-11-25T08:00:00.000Z'));
      visitServer();
      await openVisit();

      expect(screen.queryByRole('button', { name: texts.open })).not.toBeInTheDocument();
      expect(screen.getByText(ro.refuse.past)).toBeInTheDocument();
    });
  });

  describe('a marked visit', () => {
    const MARKED = {
      access_reported_at: '2026-11-24T07:50:00.000Z',
      access_reason: 'nobody_answers',
    } as const;

    it('locks the signature until the inspector got in after all', async () => {
      visitServer(MARKED);
      await renderAppRoute(`/field/inspections/${VISIT.id}`, { auth: signedInAs('inspector') });
      const user = userEvent.setup();

      expect(await screen.findByText(ro.mark.noAccess)).toBeInTheDocument();
      expect(screen.getByRole('checkbox', { name: workspaceSections[0]?.check_ro })).toBeDisabled();
      expect(button(ro.consent.sign)).toBeDisabled();
      expect(screen.queryByRole('heading', { name: ro.refuse.title })).not.toBeInTheDocument();
      await user.click(button(ro.mark.withdraw));

      await waitFor(() => {
        expect(toast.success).toHaveBeenCalledWith(ro.mark.withdrawn);
      });
      expect(screen.queryByText(ro.mark.noAccess)).not.toBeInTheDocument();
      expect(button(texts.open)).toBeEnabled();
    });

    it('stays marked when the withdrawal does not leave the phone', async () => {
      visitServer(MARKED);
      server.use(http.post(rpc('withdraw_no_access_report'), () => HttpResponse.error()));
      await renderAppRoute(`/field/inspections/${VISIT.id}`, { auth: signedInAs('inspector') });
      await userEvent.setup().click(await screen.findByRole('button', { name: ro.mark.withdraw }));

      expect(await screen.findByText(ro.mark.notSent)).toBeInTheDocument();
      expect(screen.getByText(ro.mark.noAccess)).toBeInTheDocument();
    });

    it('cannot be withdrawn after the visit day', async () => {
      vi.setSystemTime(new Date('2026-11-25T08:00:00.000Z'));
      visitServer(MARKED);
      await renderAppRoute(`/field/inspections/${VISIT.id}`, { auth: signedInAs('inspector') });

      expect(await screen.findByText(ro.mark.noAccess)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: ro.mark.withdraw })).not.toBeInTheDocument();
    });
  });
});
