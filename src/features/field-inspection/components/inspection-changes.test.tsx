import { act, render, screen, waitFor, within } from '@testing-library/react';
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

const [firstQuestion, secondQuestion] = workspaceQuestions;

const CONSENT = {
  language: 'ro',
  signer_name: 'D. Popescu',
  signed_at: '2026-11-24T07:20:00.000Z',
};

const PROGRESS = {
  answered: 2,
  total: 2,
  photos: 1,
  videos: 0,
  missing_media: 0,
  score: 8.5,
  categories: [
    { category_id: 'wc1', answered: 1, total: 1, score: 10 },
    { category_id: 'wc2', answered: 1, total: 1, score: 6.5 },
  ],
};

const REVIEW_NOTES = [
  {
    id: 'n1',
    question_id: null,
    round: 2,
    body: 'Verifică tot dosarul.',
    created_at: '2026-11-26T09:00:00.000Z',
  },
  {
    id: 'n2',
    question_id: 'wq2',
    round: 2,
    body: 'Descrie pata din baie.',
    created_at: '2026-11-26T09:00:00.000Z',
  },
  {
    id: 'n3',
    question_id: 'wq1',
    round: 1,
    body: 'Poza e neclară.',
    created_at: '2026-11-25T09:00:00.000Z',
  },
];

const SENT = {
  status: 'completed',
  started_at: '2026-11-14T07:20:00.000Z',
  starts_at: '2026-11-14T07:30:00.000Z',
  ends_at: '2026-11-14T09:30:00.000Z',
  submitted_at: '2026-11-14T09:00:00.000Z',
  form_version_id: 'wv1',
  consent_version_id: 'cv1',
  score: 8.5,
} as const;

const REQUESTED = {
  ...SENT,
  review_status: 'changes_requested',
  changes_requested_at: '2026-11-26T09:00:00.000Z',
} as const;

const SUBMITTED = { ...SENT, review_status: 'submitted' } as const;

type Overrides = Partial<WorkspaceInspection>;

async function openWorkspace(
  initial: Overrides,
  options: { progress?: object; before?: Parameters<typeof server.use>; path?: string } = {},
) {
  let inspection = buildWorkspaceInspection(initial);
  const handlers = workspaceHandlers({
    inspection,
    answers: [
      { question_id: 'wq1', answer: 'good', note: '' },
      { question_id: 'wq2', answer: 'acceptable', note: 'O pată mică.' },
    ],
    media: [
      {
        id: 'm1',
        question_id: 'wq1',
        kind: 'photo',
        path: `${inspection.id}/question/photo-1.webp`,
        created_at: '2026-11-14T07:25:00.000Z',
      },
    ],
    consent: CONSENT,
    progress: options.progress ?? PROGRESS,
    reviewNotes: REVIEW_NOTES,
  });
  server.use(
    ...(options.before ?? []),
    http.post(supabaseUrl('/rest/v1/rpc/inspector_workspace'), () =>
      HttpResponse.json([inspection]),
    ),
    ...handlers,
  );
  const view = await renderAppRoute(`/field/inspections/${inspection.id}${options.path ?? ''}`, {
    auth: signedInAs('inspector'),
  });
  render(<Toaster />);
  return {
    ...view,
    user: userEvent.setup(),
    change: (next: Overrides) => {
      inspection = buildWorkspaceInspection(next);
    },
  };
}

function resubmitButton() {
  return screen.findByRole('button', { name: ro.resubmit.action });
}

async function confirmResubmit(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await resubmitButton());
  const dialog = await screen.findByRole('alertdialog', { name: ro.resubmit.title });
  return within(dialog).getByRole('button', { name: ro.resubmit.action });
}

describe('requested changes', { timeout: 20_000 }, () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-26T10:00:00.000Z'));
  });

  afterEach(() => {
    toast.dismiss();
    vi.useRealTimers();
  });

  it('shows the latest round, keeps older rounds folded and opens the question with a note', async () => {
    const { user } = await openWorkspace(REQUESTED);

    const request = await screen.findByRole('region', { name: ro.changes.title });
    expect(within(request).getByText('Verifică tot dosarul.')).toBeInTheDocument();
    expect(within(request).getByRole('link', { name: /Descrie pata din baie/u })).toHaveAttribute(
      'href',
      expect.stringContaining('section=umez#question-wq2'),
    );
    expect(screen.queryByText('Poza e neclară.')).not.toBeInTheDocument();

    const question = screen.getByRole('article', { name: secondQuestion?.text_ro });
    expect(within(question).getByText('Descrie pata din baie.')).toBeInTheDocument();
    expect(within(question).getByRole('radio', { name: ro.question.answers.good })).toBeEnabled();

    await user.click(
      within(request).getByRole('button', {
        name: ro.changes.earlier_one.replace('{{count}}', '1'),
      }),
    );
    expect(await within(request).findByText('Poza e neclară.')).toBeInTheDocument();
  });

  it('keeps the resubmission off while something is missing and links to it', async () => {
    await openWorkspace(REQUESTED, { progress: { ...PROGRESS, answered: 2, missing_media: 1 } });

    const button = await resubmitButton();
    expect(button).toBeDisabled();
    expect(button).not.toHaveAccessibleDescription(ro.aside.notSigned);
  });

  it('saves the note being written, then resubmits once without a signature or the owner', async () => {
    const calls: string[] = [];
    const { user, change } = await openWorkspace(REQUESTED, {
      before: [
        http.post(supabaseUrl('/rest/v1/rpc/save_inspection_answer'), async ({ request }) => {
          calls.push(`save:${String(Reflect.get(Object(await request.json()), 'p_note'))}`);
          return HttpResponse.json(2);
        }),
        http.post(supabaseUrl('/rest/v1/rpc/resubmit_inspection'), () => {
          calls.push('resubmit');
          change({ ...SUBMITTED });
          return new HttpResponse(null, { status: 204 });
        }),
      ],
    });

    const note = await screen.findByRole('textbox', { name: ro.question.noteLabel });
    await user.type(note, ' Uscată.');
    const confirm = await confirmResubmit(user);
    expect(screen.queryByRole('textbox', { name: ro.confirm.ownerName })).not.toBeInTheDocument();
    await waitFor(() => {
      expect(confirm).toBeEnabled();
    });
    await user.dblClick(confirm);

    expect(await screen.findByText(ro.resubmit.done)).toBeInTheDocument();
    expect(calls).toEqual(['save:O pată mică. Uscată.', 'resubmit']);
    expect(screen.queryByText(ro.withdrawn.title)).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: ro.changes.title })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: ro.resubmit.action })).not.toBeInTheDocument();
  });

  it('does not resubmit when the note cannot be saved and keeps the text', async () => {
    let resubmitted = 0;
    const { user } = await openWorkspace(REQUESTED, {
      before: [
        http.post(supabaseUrl('/rest/v1/rpc/save_inspection_answer'), () => HttpResponse.error()),
        http.post(supabaseUrl('/rest/v1/rpc/resubmit_inspection'), () => {
          resubmitted += 1;
          return new HttpResponse(null, { status: 204 });
        }),
      ],
    });

    const note = await screen.findByRole('textbox', { name: ro.question.noteLabel });
    await user.type(note, ' Uscată.');
    await user.tab();
    expect(await screen.findByText(ro.question.unsaved.note)).toBeInTheDocument();

    await user.click(await confirmResubmit(user));
    const dialog = screen.getByRole('alertdialog', { name: ro.resubmit.title });
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      ro.resubmit.unsaved.replace('{{number}}', '02'),
    );
    expect(resubmitted).toBe(0);
    expect(note).toHaveValue('O pată mică. Uscată.');
  });

  it('keeps an unsaved answer, blocks the resubmission until it is saved, then sends it', async () => {
    let isDown = false;
    const calls: unknown[] = [];
    const { user } = await openWorkspace(REQUESTED, {
      path: '?section=struct',
      before: [
        http.post(supabaseUrl('/rest/v1/rpc/inspector_workspace'), () =>
          isDown ? HttpResponse.error() : undefined,
        ),
        http.post(supabaseUrl('/rest/v1/rpc/save_inspection_answer'), async ({ request }) => {
          if (isDown) {
            return HttpResponse.error();
          }
          calls.push(await request.json());
          return HttpResponse.json(2);
        }),
        http.post(supabaseUrl('/rest/v1/rpc/resubmit_inspection'), () => {
          calls.push('resubmit');
          return new HttpResponse(null, { status: 204 });
        }),
      ],
    });

    const question = await screen.findByRole('article', { name: firstQuestion?.text_ro });
    isDown = true;
    await user.click(within(question).getByRole('radio', { name: ro.question.answers.acceptable }));
    expect(await within(question).findByText(ro.question.unsaved.answer)).toBeInTheDocument();
    expect(
      within(question).getByRole('radio', { name: ro.question.answers.acceptable }),
    ).toBeChecked();

    const confirm = await confirmResubmit(user);
    await user.click(confirm);
    const dialog = screen.getByRole('alertdialog', { name: ro.resubmit.title });
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      ro.resubmit.unsaved.replace('{{number}}', '01'),
    );
    expect(calls).toEqual([]);

    isDown = false;
    await user.click(within(dialog).getByRole('button', { name: ro.resubmit.action }));
    await waitFor(() => {
      expect(calls).toEqual([
        expect.objectContaining({ p_question_id: 'wq1', p_answer: 'acceptable' }),
        'resubmit',
      ]);
    });
  });

  it('sends the unsaved answer again on retry', async () => {
    let isDown = true;
    const saved: unknown[] = [];
    const { user } = await openWorkspace(REQUESTED, {
      path: '?section=struct',
      before: [
        http.post(supabaseUrl('/rest/v1/rpc/save_inspection_answer'), async ({ request }) => {
          if (isDown) {
            return HttpResponse.error();
          }
          saved.push(await request.json());
          return HttpResponse.json(2);
        }),
      ],
    });

    const question = await screen.findByRole('article', { name: firstQuestion?.text_ro });
    const problem = within(question).getByRole('radio', { name: ro.question.answers.problem });
    await user.click(problem);
    expect(await within(question).findByText(ro.question.unsaved.answer)).toBeInTheDocument();
    expect(problem).toBeChecked();

    isDown = false;
    await user.click(within(question).getByRole('button', { name: roCommon.actions.retry }));
    await waitFor(() => {
      expect(saved).toEqual([
        expect.objectContaining({ p_question_id: 'wq1', p_answer: 'problem' }),
      ]);
    });
    await waitFor(() => {
      expect(screen.queryByText(ro.question.unsaved.answer)).not.toBeInTheDocument();
    });
    expect(problem).toBeChecked();
  });

  it('saves the unsaved answer before the first submission and sends nothing if that fails', async () => {
    let isDown = true;
    const calls: unknown[] = [];
    const { user } = await openWorkspace(
      { ...SENT, status: 'in_progress', submitted_at: null, score: null },
      {
        path: '?section=struct',
        before: [
          http.post(supabaseUrl('/rest/v1/rpc/save_inspection_answer'), async ({ request }) => {
            if (isDown) {
              return HttpResponse.error();
            }
            calls.push(await request.json());
            return HttpResponse.json(2);
          }),
          http.post(supabaseUrl('/rest/v1/rpc/submit_inspection'), () => {
            calls.push('submit');
            return new HttpResponse(null, { status: 204 });
          }),
        ],
      },
    );

    const question = await screen.findByRole('article', { name: firstQuestion?.text_ro });
    await user.click(within(question).getByRole('radio', { name: ro.question.answers.problem }));
    expect(await within(question).findByText(ro.question.unsaved.answer)).toBeInTheDocument();

    await user.click(await screen.findByRole('button', { name: ro.aside.submit }));
    const dialog = await screen.findByRole('alertdialog', { name: ro.confirm.title });
    await user.click(within(dialog).getByRole('button', { name: ro.confirm.confirm }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      ro.confirm.unsaved.replace('{{number}}', '01'),
    );
    expect(calls).toEqual([]);

    isDown = false;
    await user.dblClick(within(dialog).getByRole('button', { name: ro.confirm.confirm }));
    await waitFor(() => {
      expect(calls).toEqual([
        expect.objectContaining({ p_question_id: 'wq1', p_answer: 'problem' }),
        'submit',
      ]);
    });
  });

  it.each([
    { name: 'a first choice', isRetry: false, isLost: false },
    { name: 'a retry', isRetry: true, isLost: false },
    { name: 'a first choice that fails', isRetry: false, isLost: true },
  ])('keeps the last answer when it changes during $name', async ({ isRetry, isLost }) => {
    let isDown = isRetry;
    let release: (() => void) | undefined;
    const calls: unknown[] = [];
    const finished: unknown[] = [];
    const { user } = await openWorkspace(REQUESTED, {
      path: '?section=struct',
      before: [
        http.get(supabaseUrl('/rest/v1/inspection_answers'), () =>
          HttpResponse.json([
            {
              question_id: 'wq1',
              answer: finished.at(-1) ?? 'good',
              note: '',
              version: 1 + finished.length,
            },
            { question_id: 'wq2', answer: 'acceptable', note: '', version: 1 },
          ]),
        ),
        http.post(supabaseUrl('/rest/v1/rpc/save_inspection_answer'), async ({ request }) => {
          if (isDown) {
            return HttpResponse.error();
          }
          const answer: unknown = Reflect.get(Object(await request.json()), 'p_answer');
          calls.push(answer);
          if (calls.length === 1) {
            await new Promise<void>((resolve) => {
              release = resolve;
            });
            if (isLost) {
              return HttpResponse.error();
            }
          }
          finished.push(answer);
          return HttpResponse.json(2);
        }),
      ],
    });

    const question = await screen.findByRole('article', { name: firstQuestion?.text_ro });
    const option = (name: string) => within(question).getByRole('radio', { name });
    await user.click(option(ro.question.answers.problem));
    if (isRetry) {
      await within(question).findByText(ro.question.unsaved.answer);
      isDown = false;
      await user.click(within(question).getByRole('button', { name: roCommon.actions.retry }));
    }
    await waitFor(() => {
      expect(calls).toEqual(['problem']);
    });

    await user.click(option(ro.question.answers.acceptable));
    expect(option(ro.question.answers.acceptable)).toBeChecked();
    expect(
      await within(question).findByText(ro.question.saving, {}, { timeout: 3000 }),
    ).toBeInTheDocument();
    expect(calls).toEqual(['problem']);

    release?.();
    await waitFor(() => {
      expect(finished).toEqual(isLost ? ['acceptable'] : ['problem', 'acceptable']);
    });
    await waitFor(() => {
      expect(within(question).queryByText(ro.question.saving)).not.toBeInTheDocument();
    });
    expect(option(ro.question.answers.acceptable)).toBeChecked();
    expect(within(question).queryByText(ro.question.unsaved.answer)).not.toBeInTheDocument();
  });

  it.each([
    { edit: '', message: ro.question.unsaved.answer },
    { edit: ' Uscată.', message: ro.question.unsaved.both },
  ])('names only what was not saved (note edit: "$edit")', async ({ edit, message }) => {
    const { user } = await openWorkspace(REQUESTED, {
      before: [
        http.post(supabaseUrl('/rest/v1/rpc/save_inspection_answer'), () => HttpResponse.error()),
      ],
    });

    const question = await screen.findByRole('article', { name: secondQuestion?.text_ro });
    if (edit) {
      await user.type(within(question).getByRole('textbox', { name: ro.question.noteLabel }), edit);
    }
    await user.click(within(question).getByRole('radio', { name: ro.question.answers.problem }));

    expect(await within(question).findByText(message)).toBeInTheDocument();
  });

  it('scrolls to the question every time its link is pressed', async () => {
    const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView');
    onTestFinished(() => {
      scrollIntoView.mockRestore();
    });
    const { user, router } = await openWorkspace(REQUESTED);

    const link = await screen.findByRole('link', { name: /Descrie pata din baie/u });
    await user.click(link);
    await waitFor(() => {
      expect(router.state.location.hash).toBe('question-wq2');
    });
    const navigate = vi.spyOn(router, 'navigate');
    scrollIntoView.mockClear();
    await user.click(link);

    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('says the request is closed and leaves the unsaved text to copy', async () => {
    const { user, change } = await openWorkspace(REQUESTED, {
      before: [
        http.post(supabaseUrl('/rest/v1/rpc/save_inspection_answer'), () =>
          postgrestErrorResponse('P0001', 'inspection_not_in_progress', 400),
        ),
      ],
    });

    const note = await screen.findByRole('textbox', { name: ro.question.noteLabel });
    change({ ...SUBMITTED });
    await user.type(note, ' Uscată.');
    await user.tab();

    expect(await screen.findByText(ro.withdrawn.title)).toBeInTheDocument();
    expect(screen.getAllByText(ro.withdrawn.text).length).toBeGreaterThan(0);
    const kept = screen.getByRole('textbox', { name: ro.question.noteLabel });
    expect(kept).toHaveValue('O pată mică. Uscată.');
    expect(kept).toHaveAttribute('readonly');
    expect(await screen.findByText(ro.question.unsavedClosed.note)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: ro.resubmit.action })).not.toBeInTheDocument();
  });

  it('drops the unsaved answer and note of a withdrawn request once a new one arrives', async () => {
    let isClosed = false;
    const calls: unknown[] = [];
    const { user, change, queryClient } = await openWorkspace(REQUESTED, {
      before: [
        http.post(supabaseUrl('/rest/v1/rpc/save_inspection_answer'), async ({ request }) => {
          if (isClosed) {
            return postgrestErrorResponse('P0001', 'inspection_not_in_progress', 400);
          }
          calls.push(await request.json());
          return HttpResponse.json(2);
        }),
        http.post(supabaseUrl('/rest/v1/rpc/resubmit_inspection'), () => {
          calls.push('resubmit');
          return new HttpResponse(null, { status: 204 });
        }),
      ],
    });
    const question = await screen.findByRole('article', { name: secondQuestion?.text_ro });
    const note = () => screen.getByRole('textbox', { name: ro.question.noteLabel });
    const option = (name: string) =>
      within(screen.getByRole('article', { name: secondQuestion?.text_ro })).getByRole('radio', {
        name,
      });

    isClosed = true;
    change({ ...REQUESTED, ...SUBMITTED });
    await user.type(note(), ' Uscată.');
    await user.click(within(question).getByRole('radio', { name: ro.question.answers.problem }));
    expect(await screen.findByText(ro.withdrawn.title)).toBeInTheDocument();
    expect(note()).toHaveValue('O pată mică. Uscată.');

    isClosed = false;
    change({ ...REQUESTED, changes_requested_at: '2026-11-26T09:45:00.000Z' });
    await act(() => queryClient.invalidateQueries());

    await waitFor(() => {
      expect(note()).toHaveValue('O pată mică.');
    });
    expect(option(ro.question.answers.acceptable)).toBeChecked();
    expect(screen.queryByText(ro.question.unsaved.both)).not.toBeInTheDocument();

    await user.click(await confirmResubmit(user));
    await waitFor(() => {
      expect(calls).toEqual(['resubmit']);
    });
  });

  it('says the request is closed when the resubmission comes too late', async () => {
    const { user, change } = await openWorkspace(REQUESTED, {
      before: [
        http.post(supabaseUrl('/rest/v1/rpc/resubmit_inspection'), () => {
          change({ ...SUBMITTED });
          return postgrestErrorResponse('P0001', 'inspection_changes_not_requested', 400);
        }),
      ],
    });

    await user.click(await confirmResubmit(user));

    expect(await screen.findByText(ro.withdrawn.title)).toBeInTheDocument();
    expect(screen.queryByText(ro.resubmit.done)).not.toBeInTheDocument();
  });

  it('does not blame the administrator when the answer to a saved resubmission is lost', async () => {
    let resubmitted = 0;
    const { user, change } = await openWorkspace(REQUESTED, {
      before: [
        http.post(supabaseUrl('/rest/v1/rpc/resubmit_inspection'), () => {
          resubmitted += 1;
          change({ ...SUBMITTED });
          return HttpResponse.error();
        }),
      ],
    });

    await user.click(await confirmResubmit(user));

    expect(await screen.findByText('Cererea e închisă')).toBeInTheDocument();
    await waitFor(() => {
      expect(
        screen.getAllByText('Cererea de completare e închisă. Nu mai ai nimic de completat aici.'),
      ).toHaveLength(2);
    });
    expect(screen.queryByText(/retras/u)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: ro.resubmit.action })).not.toBeInTheDocument();
    expect(resubmitted).toBe(1);
  });

  it.each([
    { name: 'submitted', overrides: SUBMITTED, text: ro.submitted.text },
    {
      name: 'approved',
      overrides: {
        ...SENT,
        status: 'book_ready',
        review_status: 'approved',
        approved_at: '2026-11-25T09:00:00.000Z',
      } as const,
      text: ro.submitted.approvedText,
    },
  ])('keeps the whole $name file open for reading only', async ({ overrides, text }) => {
    const { user } = await openWorkspace(overrides, { path: '?section=struct' });

    expect(await screen.findByText(text)).toBeInTheDocument();
    const first = screen.getByRole('article', { name: firstQuestion?.text_ro });
    expect(within(first).getByRole('radio', { name: ro.question.answers.good })).toBeDisabled();
    expect(
      screen.queryByRole('button', {
        name: ro.question.removePhoto.replace('{{index}}', '1').replace('{{number}}', '1.1'),
      }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: ro.aside.submit })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: ro.resubmit.action })).not.toBeInTheDocument();

    const nav = screen.getByRole('navigation', { name: ro.nav.label });
    await user.click(within(nav).getByRole('link', { name: /Umezeală/u }));
    const note = await screen.findByRole('textbox', { name: ro.question.noteLabel });
    expect(note).toHaveValue('O pată mică.');
    expect(note).toHaveAttribute('readonly');
  });

  it('explains when the file can no longer be opened', async () => {
    server.use(
      http.post(supabaseUrl('/rest/v1/rpc/inspector_workspace'), () => HttpResponse.json([])),
    );
    await renderAppRoute(`/field/inspections/${buildWorkspaceInspection().id}`, {
      auth: signedInAs('inspector'),
    });

    expect(await screen.findByText(ro.unavailable.title)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: ro.submitted.back })).toHaveAttribute(
      'href',
      expect.stringContaining('/field'),
    );
    expect(screen.queryByText(roCommon.pages.error.title)).not.toBeInTheDocument();
  });
});
