import type { QueryClient } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { toast } from 'sonner';
import { Toaster } from '@/components/ui/sonner';
import { inspectionQueries } from '@/features/inspections';
import roCommon from '@/i18n/locales/ro/common.json';
import ro from '@/i18n/locales/ro/fieldInspection.json';
import { buildAgendaInspection } from '@/test/factories/agenda-inspection';
import { signedInAs } from '@/test/factories/auth';
import { buildWorkspaceInspection } from '@/test/factories/field-inspection';
import { workspaceHandlers, workspaceSections } from '@/test/msw/handlers/field-inspection';
import { agendaResponse } from '@/test/msw/handlers/inspections';
import { postgrestErrorResponse } from '@/test/msw/postgrest-error';
import { server } from '@/test/msw/server';
import { supabaseUrl } from '@/test/msw/supabase-url';
import { renderAppRoute } from '@/test/render';
import { signatureUploads } from '../signature-uploads';

const VISIT = buildWorkspaceInspection();

const START_URL = supabaseUrl('/rest/v1/rpc/start_inspection');

const UPLOAD_URL = supabaseUrl('/storage/v1/object/inspection-media/*');

const STARTED = {
  status: 'in_progress',
  started_at: '2026-11-24T07:01:00.000Z',
  form_version_id: 'wv1',
  consent_version_id: 'cv1',
} as const;

const CONSENT = {
  language: 'ro',
  signer_name: VISIT.access_name,
  signed_at: '2026-11-24T07:01:00.000Z',
};

const UNREAD = 'unread';

function visitServer({ isMine, reason }: { isMine: boolean; reason: string | null }) {
  const state = { isMine, reason, isStarted: false, isOffline: false, asked: 0, reads: 0 };
  server.use(
    http.post(supabaseUrl('/rest/v1/rpc/inspector_workspace'), () => {
      state.reads += 1;
      if (state.isOffline) {
        return HttpResponse.error();
      }
      return HttpResponse.json(
        state.isMine ? [state.isStarted ? { ...VISIT, ...STARTED } : VISIT] : [],
      );
    }),
    http.post(supabaseUrl('/rest/v1/rpc/inspector_visit_outcome'), () => {
      state.asked += 1;
      return state.reason === UNREAD ? HttpResponse.error() : HttpResponse.json(state.reason);
    }),
    http.get(supabaseUrl('/rest/v1/inspection_consents'), () =>
      HttpResponse.json(state.isStarted ? [CONSENT] : []),
    ),
    ...workspaceHandlers({ inspection: VISIT }),
  );
  return state;
}

function openVisit() {
  return renderAppRoute(`/field/inspections/${VISIT.id}`, { auth: signedInAs('inspector') });
}

function failedMutations(queryClient: QueryClient) {
  return queryClient.getMutationCache().findAll({ status: 'error' }).length;
}

async function signVisit(user: UserEvent) {
  await user.click(await screen.findByRole('checkbox', { name: workspaceSections[0]?.check_ro }));
  const pad = screen.getByRole('img', { name: ro.consent.signatureArea });
  await user.pointer([
    { keys: '[MouseLeft>]', target: pad, coords: { clientX: 10, clientY: 10 } },
    { target: pad, coords: { clientX: 60, clientY: 40 } },
    { keys: '[/MouseLeft]', target: pad },
  ]);
  const sign = screen.getByRole('button', { name: ro.consent.sign });
  await waitFor(() => {
    expect(sign).toBeEnabled();
  });
  await user.click(sign);
}

function stubCanvas() {
  const names = ['getContext', 'toBlob', 'setPointerCapture'] as const;
  const context = new Proxy({}, { get: () => () => undefined, set: () => true });
  const stubs = {
    getContext: () => context,
    toBlob: (done: (blob: Blob) => void) => {
      done(new Blob(['x'], { type: 'image/png' }));
    },
    setPointerCapture: () => undefined,
  };
  const originals = names.map((name) =>
    Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, name),
  );
  for (const name of names) {
    Object.defineProperty(HTMLCanvasElement.prototype, name, {
      configurable: true,
      value: stubs[name],
    });
  }
  onTestFinished(() => {
    names.forEach((name, index) => {
      const original = originals[index];
      if (original) {
        Object.defineProperty(HTMLCanvasElement.prototype, name, original);
      } else {
        Reflect.deleteProperty(HTMLCanvasElement.prototype, name);
      }
    });
  });
}

describe('what happened to a visit', { timeout: 20_000 }, () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-24T07:00:00.000Z'));
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    toast.dismiss();
  });

  describe('when the page is opened from an old agenda', () => {
    it.each([
      ['cancelled_by_client', ro.gone.reason.client, null],
      ['closed_by_office', ro.gone.reason.administrator, ro.gone.detail.administrator],
      ['consent_refused', ro.gone.reason.refused, ro.gone.detail.refused],
      ['no_longer_assigned', ro.gone.title, null],
      [null, ro.unavailable.title, ro.unavailable.text],
      ['something_new', ro.unavailable.title, ro.unavailable.text],
    ])('says it for %s', async (reason, title, text) => {
      visitServer({ isMine: false, reason });
      await openVisit();

      expect(await screen.findByText(title)).toBeInTheDocument();
      if (text !== null) {
        expect(screen.getByText(text)).toBeInTheDocument();
      }
      expect(screen.getByRole('link', { name: ro.submitted.back })).toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: roCommon.actions.retry }),
      ).not.toBeInTheDocument();
      expect(screen.queryByText(new RegExp(VISIT.address_text, 'u'))).not.toBeInTheDocument();
    });

    it('does not guess when the reason cannot be read, and asks again on request', async () => {
      const state = visitServer({ isMine: false, reason: UNREAD });
      await openVisit();
      const user = userEvent.setup();

      expect(await screen.findByText(ro.unavailable.title)).toBeInTheDocument();
      expect(screen.queryByText(ro.gone.title)).not.toBeInTheDocument();
      state.reason = 'cancelled_by_client';
      await user.click(screen.getByRole('button', { name: roCommon.actions.retry }));

      expect(await screen.findByText(ro.gone.reason.client)).toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: roCommon.actions.retry }),
      ).not.toBeInTheDocument();
    });

    it('opens the visit when the new request finds it given back', async () => {
      const state = visitServer({ isMine: false, reason: UNREAD });
      await openVisit();
      const retry = await screen.findByRole('button', { name: roCommon.actions.retry });
      state.isMine = true;
      state.reason = 'assigned';
      await userEvent.setup().click(retry);

      expect(
        await screen.findByRole('heading', { name: ro.consent.title }, { timeout: 5000 }),
      ).toBeInTheDocument();
    });

    it('opens the visit when it was given back in the meantime', async () => {
      const state = visitServer({ isMine: false, reason: 'assigned' });
      server.use(
        http.post(supabaseUrl('/rest/v1/rpc/inspector_visit_outcome'), () => {
          state.isMine = true;
          return HttpResponse.json('assigned');
        }),
      );
      await openVisit();

      expect(await screen.findByRole('heading', { name: ro.consent.title })).toBeInTheDocument();
    });

    it('reads once more, then stops, when the visit still does not come', async () => {
      const state = visitServer({ isMine: false, reason: 'assigned' });
      await openVisit();

      expect(await screen.findByRole('button', { name: roCommon.actions.retry })).toBeEnabled();
      expect(screen.getByText(ro.unavailable.title)).toBeInTheDocument();
      expect(state.reads).toBe(2);
      expect(state.asked).toBe(1);
    });
  });

  describe('when the page was already open', () => {
    it('gives the reason once, hides the contact and drops the visit from the agenda', async () => {
      const state = visitServer({ isMine: true, reason: 'cancelled_by_client' });
      const warning = vi.spyOn(toast, 'warning');
      const { queryClient } = await openVisit();
      render(<Toaster />);
      expect(await screen.findByText(VISIT.access_phone)).toBeInTheDocument();
      const agenda = inspectionQueries.agenda({ from: 'a', to: 'b' }).queryKey;
      queryClient.setQueryData(agenda, [buildAgendaInspection({ id: VISIT.id })]);
      state.isMine = false;
      await act(() => queryClient.refetchQueries({ queryKey: ['field-inspection'] }));

      const notice = await screen.findByRole('alert');
      expect(await within(notice).findByText(ro.gone.reason.client)).toBeInTheDocument();
      expect(within(notice).getByText(ro.gone.closed)).toBeInTheDocument();
      expect(screen.queryByText(new RegExp(VISIT.access_name, 'u'))).not.toBeInTheDocument();
      expect(screen.queryByText(/\+40/u)).not.toBeInTheDocument();
      expect(screen.queryByRole('img', { name: ro.consent.signatureArea })).not.toBeInTheDocument();
      expect(screen.getByText(VISIT.address_text)).toBeInTheDocument();
      expect(queryClient.getQueryData(agenda)).toEqual([]);
      expect(new Set(warning.mock.calls.map(([title]) => title))).toEqual(
        new Set([ro.gone.reason.client]),
      );
    });

    it('changes only the panel when the reason comes late', async () => {
      const state = visitServer({ isMine: true, reason: UNREAD });
      const warning = vi.spyOn(toast, 'warning');
      const { queryClient } = await openVisit();
      await screen.findByText(VISIT.access_phone);
      state.isMine = false;
      await act(() => queryClient.refetchQueries({ queryKey: ['field-inspection'] }));
      const notice = await screen.findByRole('alert');
      expect(within(notice).getByText(ro.gone.title)).toBeInTheDocument();
      await waitFor(() => {
        expect(warning).toHaveBeenCalledTimes(1);
      });
      const back = within(notice).getByRole('link', { name: ro.submitted.back });
      act(() => {
        back.focus();
      });

      state.reason = 'closed_by_office';
      await act(() => queryClient.refetchQueries({ queryKey: ['field-inspection', 'outcome'] }));

      expect(await within(notice).findByText(ro.gone.reason.administrator)).toBeInTheDocument();
      expect(within(notice).getByText(ro.gone.detail.administrator)).toBeInTheDocument();
      expect(back).toHaveFocus();
      expect(warning).toHaveBeenCalledTimes(1);
    });

    it('keeps the panel when the account is no longer an inspector', async () => {
      const state = visitServer({ isMine: true, reason: null });
      const { queryClient } = await openVisit();
      await screen.findByText(VISIT.access_phone);
      state.isMine = false;
      await act(() => queryClient.refetchQueries({ queryKey: ['field-inspection'] }));

      expect(within(await screen.findByRole('alert')).getByText(ro.gone.title)).toBeInTheDocument();
      expect(screen.queryByText(ro.unavailable.title)).not.toBeInTheDocument();
    });
  });

  describe('when signing', () => {
    beforeEach(() => {
      vi.setSystemTime(new Date('2026-11-24T07:30:00.000Z'));
      stubCanvas();
    });

    it('gives only the reason when the storage refuses the signature', async () => {
      const state = visitServer({ isMine: true, reason: 'cancelled_by_client' });
      let starts = 0;
      server.use(
        http.post(UPLOAD_URL, () => {
          state.isMine = false;
          return HttpResponse.json(
            { statusCode: '403', error: 'Unauthorized', message: 'row-level security' },
            { status: 400 },
          );
        }),
        http.post(START_URL, () => {
          starts += 1;
          return new HttpResponse(null, { status: 204 });
        }),
      );
      const { queryClient } = await openVisit();
      await signVisit(userEvent.setup());

      const notice = await screen.findByRole('alert');
      expect(await within(notice).findByText(ro.gone.reason.client)).toBeInTheDocument();
      await waitFor(() => {
        expect(notice).toHaveFocus();
      });
      expect(failedMutations(queryClient)).toBe(0);
      expect(starts).toBe(0);
    });

    it.each(['inspection_not_found', 'inspection_not_startable'])(
      'gives only the reason when the start is refused with %s',
      async (refusal) => {
        const state = visitServer({ isMine: true, reason: 'closed_by_office' });
        server.use(
          http.post(UPLOAD_URL, () => HttpResponse.json({ Key: 'signature.png' })),
          http.post(START_URL, () => {
            state.isMine = false;
            return postgrestErrorResponse('P0001', refusal, 400);
          }),
        );
        const { queryClient } = await openVisit();
        await signVisit(userEvent.setup());

        expect(await screen.findByText(ro.gone.reason.administrator)).toBeInTheDocument();
        expect(failedMutations(queryClient)).toBe(0);
      },
    );

    it('goes on when the start was saved and only the answer was lost', async () => {
      const state = visitServer({ isMine: true, reason: 'assigned' });
      let removals = 0;
      server.use(
        http.post(UPLOAD_URL, () => HttpResponse.json({ Key: 'signature.png' })),
        http.post(START_URL, () => {
          state.isStarted = true;
          return HttpResponse.error();
        }),
        http.delete(supabaseUrl('/storage/v1/object/inspection-media'), () => {
          removals += 1;
          return HttpResponse.json([]);
        }),
      );
      const { queryClient, router } = await openVisit();
      await signVisit(userEvent.setup());

      await waitFor(() => {
        expect(screen.queryByRole('heading', { name: ro.consent.title })).not.toBeInTheDocument();
      });
      await waitFor(() => {
        expect(router.state.location.search).toHaveProperty('section');
      });
      expect(failedMutations(queryClient)).toBe(0);
      expect(removals).toBe(0);
      expect(signatureUploads(VISIT.id)).toEqual([]);
    });

    it('keeps the signature path when nothing can be read after a lost answer', async () => {
      const state = visitServer({ isMine: true, reason: 'assigned' });
      let removals = 0;
      server.use(
        http.post(UPLOAD_URL, () => HttpResponse.json({ Key: 'signature.png' })),
        http.post(START_URL, () => {
          state.isOffline = true;
          return HttpResponse.error();
        }),
        http.delete(supabaseUrl('/storage/v1/object/inspection-media'), () => {
          removals += 1;
          return HttpResponse.json([]);
        }),
      );
      const { queryClient } = await openVisit();
      await signVisit(userEvent.setup());

      await waitFor(() => {
        expect(failedMutations(queryClient)).toBe(1);
      });
      expect(screen.queryByText(ro.gone.title)).not.toBeInTheDocument();
      expect(removals).toBe(0);
      expect(signatureUploads(VISIT.id)).toHaveLength(1);
    });
  });

  it('confirms a refusal whose answer was lost', async () => {
    const state = visitServer({ isMine: true, reason: 'consent_refused' });
    server.use(
      http.post(supabaseUrl('/rest/v1/rpc/refuse_inspection_consent'), () => {
        state.isMine = false;
        return HttpResponse.error();
      }),
      agendaResponse([]),
    );
    await openVisit();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: ro.refuse.open }));
    await user.click(await screen.findByRole('button', { name: ro.refuse.confirm }));

    const notice = await screen.findByRole('alert');
    expect(await within(notice).findByText(ro.gone.reason.refused)).toBeInTheDocument();
    expect(within(notice).getByText(ro.gone.detail.refused)).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});
