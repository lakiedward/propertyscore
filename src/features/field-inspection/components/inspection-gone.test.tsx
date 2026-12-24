import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { toast } from 'sonner';
import { Toaster } from '@/components/ui/sonner';
import type { WorkspaceInspection } from '@/features/field-inspection';
import roCommon from '@/i18n/locales/ro/common.json';
import ro from '@/i18n/locales/ro/fieldInspection.json';
import { signedInAs } from '@/test/factories/auth';
import { buildWorkspaceInspection } from '@/test/factories/field-inspection';
import { workspaceHandlers, workspaceQuestions } from '@/test/msw/handlers/field-inspection';
import { postgrestErrorResponse } from '@/test/msw/postgrest-error';
import { server } from '@/test/msw/server';
import { supabaseUrl } from '@/test/msw/supabase-url';
import { renderAppRoute } from '@/test/render';

const [firstQuestion] = workspaceQuestions;

const OPEN = {
  status: 'in_progress',
  started_at: '2026-11-26T07:20:00.000Z',
  form_version_id: 'wv1',
  consent_version_id: 'cv1',
} as const;

const REQUESTED = {
  ...OPEN,
  status: 'completed',
  review_status: 'changes_requested',
  submitted_at: '2026-11-26T09:00:00.000Z',
  changes_requested_at: '2026-11-26T10:00:00.000Z',
} as const;

const PROGRESS = {
  answered: 2,
  total: 2,
  photos: 1,
  videos: 0,
  missing_media: 0,
  score: 8.5,
  categories: [],
};

const SAVE_URL = supabaseUrl('/rest/v1/rpc/save_inspection_answer');

const REMOVE_PHOTO = ro.question.removePhoto.replace('{{index}}', '1').replace('{{number}}', '01');

const notFound = () => postgrestErrorResponse('P0001', 'inspection_not_found', 400);

async function openWorkspace(overrides: Partial<WorkspaceInspection> = OPEN) {
  const inspection = buildWorkspaceInspection(overrides);
  const saves: unknown[] = [];
  let access: 'mine' | 'gone' | 'offline' = 'mine';
  server.use(
    http.post(supabaseUrl('/rest/v1/rpc/inspector_workspace'), () => {
      if (access === 'offline') {
        return HttpResponse.error();
      }
      return HttpResponse.json(access === 'gone' ? [] : [inspection]);
    }),
    http.post(supabaseUrl('/rest/v1/rpc/inspection_progress'), () =>
      access === 'gone' ? notFound() : HttpResponse.json(PROGRESS),
    ),
    http.post(SAVE_URL, async ({ request }) => {
      saves.push(await request.json());
      return access === 'gone' ? notFound() : HttpResponse.json(2);
    }),
    ...workspaceHandlers({
      inspection,
      answers: [
        { question_id: 'wq1', answer: 'good', note: 'Fisură mică.' },
        { question_id: 'wq2', answer: 'good', note: '' },
      ],
      media: [
        {
          id: 'm1',
          question_id: 'wq1',
          kind: 'photo',
          path: `${inspection.id}/question/photo-1.webp`,
          created_at: '2026-11-26T07:25:00.000Z',
        },
      ],
      consent: { language: 'ro', signer_name: 'D. Popescu', signed_at: '2026-11-26T07:20:00.000Z' },
      progress: PROGRESS,
    }),
  );
  const view = await renderAppRoute(`/field/inspections/${inspection.id}?section=struct`, {
    auth: signedInAs('inspector'),
  });
  render(<Toaster />);
  return {
    ...view,
    saves,
    user: userEvent.setup(),
    setAccess: (next: typeof access) => {
      access = next;
    },
    reload: () => act(() => view.queryClient.refetchQueries({ queryKey: ['field-inspection'] })),
  };
}

const card = () => screen.findByRole('article', { name: firstQuestion?.text_ro });

const note = () => screen.getByRole('textbox', { name: ro.question.noteLabel });

async function expectGone(text: string) {
  const notice = (await screen.findAllByRole('alert')).find((item) =>
    within(item).queryByText(ro.gone.title),
  );
  if (!notice) {
    throw new Error('The notice is missing');
  }
  expect(await within(notice).findByText(text)).toBeInTheDocument();
  expect(within(notice).getByRole('link', { name: ro.submitted.back })).toBeInTheDocument();
  const first = await card();
  expect(within(first).getByRole('radio', { name: ro.question.answers.good })).toBeDisabled();
  expect(note()).toHaveAttribute('readonly');
  expect(note()).toBeEnabled();
  expect(screen.queryByRole('button', { name: REMOVE_PHOTO })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: ro.aside.submit })).not.toBeInTheDocument();
  expect(screen.queryByText(roCommon.errors.reasons.inspection_not_found)).not.toBeInTheDocument();
  expect(screen.queryByText(roCommon.errors.unknown)).not.toBeInTheDocument();
}

describe('an inspection taken away while the inspector works', { timeout: 20_000 }, () => {
  afterEach(() => {
    toast.dismiss();
  });

  it('locks the page after a refused answer', async () => {
    const { user, setAccess, queryClient } = await openWorkspace();
    await waitFor(() => {
      expect(queryClient.isFetching()).toBe(0);
    });
    setAccess('gone');

    await user.click(
      within(await card()).getByRole('radio', { name: ro.question.answers.problem }),
    );

    await expectGone(ro.gone.lost);
    expect(screen.getByText(ro.question.unsavedClosed.answer)).toBeInTheDocument();
  });

  it('keeps the note to copy and sends nothing more', async () => {
    const { user, saves, setAccess, reload } = await openWorkspace();
    await card();
    await user.type(note(), ' Lângă ușă.');
    setAccess('gone');
    await reload();

    await expectGone(ro.gone.lost);
    expect(await screen.findByText(ro.question.unsavedClosed.note)).toBeInTheDocument();
    expect(note()).toHaveValue('Fisură mică. Lângă ușă.');
    expect(saves).toEqual([]);
  });

  it('locks the page when the storage refuses a clip', async () => {
    const { setAccess } = await openWorkspace();
    server.use(
      http.post(supabaseUrl('/storage/v1/object/inspection-media/*'), () =>
        HttpResponse.json(
          {
            statusCode: '403',
            error: 'Unauthorized',
            message: 'new row violates row-level security policy',
          },
          { status: 400 },
        ),
      ),
    );
    await card();
    setAccess('gone');
    // eslint-disable-next-line testing-library/no-node-access -- the file input is hidden behind its button
    const input = document.querySelector<HTMLInputElement>(
      'input[type="file"][accept*="video/mp4"]',
    );
    if (!input) {
      throw new Error('The video input is missing');
    }
    fireEvent.change(input, {
      target: { files: [new File(['x'], 'a.mp4', { type: 'video/mp4' })] },
    });

    await expectGone(ro.gone.lost);
  });

  it('locks the page after a refused removal', async () => {
    const { user, setAccess } = await openWorkspace();
    server.use(
      http.post(supabaseUrl('/rest/v1/rpc/remove_inspection_media'), () =>
        postgrestErrorResponse('P0001', 'inspection_not_in_progress', 400),
      ),
    );
    setAccess('gone');

    await user.click(await screen.findByRole('button', { name: REMOVE_PHOTO }));

    await expectGone(ro.gone.lost);
    expect(
      screen.queryByText(roCommon.errors.reasons.inspection_not_in_progress),
    ).not.toBeInTheDocument();
  });

  it('locks the page when the send button finds it out, without claiming a loss', async () => {
    const { user, setAccess } = await openWorkspace();
    const send = await screen.findByRole('button', { name: ro.aside.submit });
    setAccess('gone');

    await user.click(send);

    await expectGone(ro.gone.closed);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('closes the owner confirmation and moves the focus to the notice', async () => {
    const { user, setAccess } = await openWorkspace();
    await user.click(await screen.findByRole('button', { name: ro.aside.submit }));
    const confirm = await screen.findByRole('button', { name: ro.confirm.confirm });
    setAccess('gone');

    await user.click(confirm);

    await expectGone(ro.gone.closed);
    expect(screen.queryByRole('button', { name: ro.confirm.confirm })).not.toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveFocus();
    });
  });

  it('drops the request to complete', async () => {
    const { setAccess, reload } = await openWorkspace(REQUESTED);
    expect(await screen.findByRole('button', { name: ro.resubmit.action })).toBeInTheDocument();
    setAccess('gone');
    await reload();

    await expectGone(ro.gone.closed);
    expect(screen.queryByRole('button', { name: ro.resubmit.action })).not.toBeInTheDocument();
    expect(screen.queryByText(ro.withdrawn.title)).not.toBeInTheDocument();
  });

  it('stays locked without signal and opens again once the inspection is back', async () => {
    const { setAccess, reload, queryClient } = await openWorkspace();
    queryClient.setDefaultOptions({ queries: { retry: false } });
    await card();
    setAccess('gone');
    await reload();
    await expectGone(ro.gone.closed);

    setAccess('offline');
    await reload();
    await expectGone(ro.gone.closed);

    setAccess('mine');
    await reload();
    await waitFor(() => {
      expect(note()).not.toHaveAttribute('readonly');
    });
    expect(screen.getByRole('button', { name: ro.aside.submit })).toBeEnabled();
  });

  it('keeps the page open when the server refuses but the inspection is still theirs', async () => {
    const { user } = await openWorkspace();
    server.use(
      http.post(SAVE_URL, () => postgrestErrorResponse('42501', 'permission denied', 403)),
    );

    await user.click(
      within(await card()).getByRole('radio', { name: ro.question.answers.problem }),
    );

    expect(await screen.findByText(roCommon.errors.forbidden)).toBeInTheDocument();
    expect(screen.queryByText(ro.gone.title)).not.toBeInTheDocument();
    expect(note()).not.toHaveAttribute('readonly');
  });

  it('says it after the inspector left the page with a note being written', async () => {
    const { user, router, saves, setAccess } = await openWorkspace();
    await card();
    await user.type(note(), ' Lângă ușă.');
    setAccess('gone');

    await act(() => router.navigate({ to: '/field', search: { day: 'today' } }));

    expect(await screen.findByText(ro.gone.title)).toBeInTheDocument();
    expect(screen.getByText(ro.gone.lost)).toBeInTheDocument();
    expect(saves).toHaveLength(1);
  });
});
