import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { toast } from 'sonner';
import { Toaster } from '@/components/ui/sonner';
import { fieldInspectionQueries, type WorkspaceInspection } from '@/features/field-inspection';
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

const OTHER_TAB = 'other-tab';

const OPEN = {
  status: 'in_progress',
  started_at: '2026-11-26T07:20:00.000Z',
  form_version_id: 'wv1',
  consent_version_id: 'cv1',
} as const;

type SaveCall = {
  p_question_id: string;
  p_answer?: string;
  p_note: string;
  p_base_version: number;
  p_tab_id: string;
  p_sequence: number;
};

type StoredAnswer = {
  question_id: string;
  answer: string;
  note: string;
  version: number;
  tab: string | null;
  sequence: number;
};

function answerStore() {
  const rows: StoredAnswer[] = ['wq1', 'wq2'].map((id) => ({
    question_id: id,
    answer: 'good',
    note: '',
    version: 1,
    tab: null,
    sequence: 0,
  }));
  const rowOf = (questionId: string) => {
    const row = rows.find((item) => item.question_id === questionId);
    if (!row) {
      throw new Error(`No answer for ${questionId}`);
    }
    return row;
  };
  const apply = (call: SaveCall) => {
    const row = rowOf(call.p_question_id);
    const isSame = row.note === call.p_note && (!call.p_answer || row.answer === call.p_answer);
    if (row.tab === call.p_tab_id) {
      if (call.p_sequence <= row.sequence) {
        return 'answer_save_outdated';
      }
    } else if (call.p_base_version !== row.version) {
      return isSame ? row.version : 'answer_changed_elsewhere';
    }
    row.answer = call.p_answer ?? row.answer;
    row.note = call.p_note;
    row.version += 1;
    row.tab = call.p_tab_id;
    row.sequence = call.p_sequence;
    return row.version;
  };
  return {
    rowOf,
    apply,
    rows: () => rows,
    changeElsewhere: (answer: string, note: string) => {
      const row = rowOf('wq1');
      Object.assign(row, { answer, note, version: row.version + 1, tab: OTHER_TAB, sequence: 1 });
    },
  };
}

function isSaveCall(value: unknown): value is SaveCall {
  return typeof value === 'object' && value !== null && 'p_sequence' in value;
}

type Interrupt = (call: SaveCall, count: number) => Promise<Response | undefined> | undefined;

async function openQuestion(options: { interrupt?: Interrupt } = {}) {
  const inspection: WorkspaceInspection = buildWorkspaceInspection(OPEN);
  const store = answerStore();
  const calls: SaveCall[] = [];
  const submissions: unknown[] = [];
  server.use(
    http.get(supabaseUrl('/rest/v1/inspection_answers'), () => HttpResponse.json(store.rows())),
    http.post(supabaseUrl('/rest/v1/rpc/save_inspection_answer'), async ({ request }) => {
      const call: unknown = await request.json();
      if (!isSaveCall(call)) {
        return postgrestErrorResponse('P0001', 'answer_order_invalid', 400);
      }
      calls.push(call);
      const interrupted = await options.interrupt?.(call, calls.length);
      if (interrupted) {
        return interrupted;
      }
      const result = store.apply(call);
      return typeof result === 'number'
        ? HttpResponse.json(result)
        : postgrestErrorResponse('P0001', result, 400);
    }),
    http.post(supabaseUrl('/rest/v1/rpc/submit_inspection'), async ({ request }) => {
      submissions.push(await request.json());
      return new HttpResponse(null, { status: 204 });
    }),
    ...workspaceHandlers({
      inspection,
      consent: { language: 'ro', signer_name: 'D. Popescu', signed_at: OPEN.started_at },
      progress: {
        answered: 2,
        total: 2,
        photos: 1,
        videos: 0,
        missing_media: 0,
        score: 8.5,
        categories: [],
      },
    }),
  );
  const { queryClient } = await renderAppRoute(
    `/field/inspections/${inspection.id}?section=struct`,
    { auth: signedInAs('inspector') },
  );
  render(<Toaster />);
  const question = await screen.findByRole('article', { name: firstQuestion?.text_ro });
  return {
    user: userEvent.setup(),
    store,
    calls,
    submissions,
    question,
    option: (name: string) => within(question).getByRole('radio', { name }),
    readAgain: () =>
      act(() =>
        queryClient.invalidateQueries({
          queryKey: fieldInspectionQueries.workspace(inspection.id).queryKey,
        }),
      ),
  };
}

describe('answer saves', { timeout: 20_000 }, () => {
  afterEach(() => {
    toast.dismiss();
    vi.restoreAllMocks();
  });

  it('numbers every save of the tab and keeps the base of the change on retry', async () => {
    const { user, calls, question, option, store } = await openQuestion({
      interrupt: (_call, count) =>
        count === 1 ? Promise.resolve(HttpResponse.error()) : undefined,
    });

    await user.click(option(ro.question.answers.problem));
    await user.click(await within(question).findByRole('button', { name: roCommon.actions.retry }));
    await waitFor(() => {
      expect(store.rowOf('wq1').answer).toBe('problem');
    });
    await user.click(within(question).getByRole('button', { name: ro.question.addNote }));
    await user.type(
      within(question).getByRole('textbox', { name: ro.question.noteLabel }),
      'Fisură.',
    );
    await user.tab();
    await waitFor(() => {
      expect(store.rowOf('wq1').note).toBe('Fisură.');
    });

    expect(calls.map((call) => call.p_base_version)).toEqual([1, 1, 2]);
    expect(new Set(calls.map((call) => call.p_tab_id)).size).toBe(1);
    const sequences = calls.map((call) => call.p_sequence);
    expect(sequences).toEqual(sequences.toSorted((a, b) => a - b));
    expect(new Set(sequences).size).toBe(3);
  });

  it('keeps the newer answer when an abandoned save reaches the server later', async () => {
    const abandon = new AbortController();
    vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(abandon.signal);
    const { user, calls, option, store, question, readAgain } = await openQuestion({
      interrupt: (_call, count) => (count === 1 ? new Promise(() => undefined) : undefined),
    });

    await user.click(option(ro.question.answers.problem));
    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });
    await user.click(option(ro.question.answers.acceptable));
    abandon.abort(new DOMException('signal timed out', 'TimeoutError'));
    await waitFor(() => {
      expect(store.rowOf('wq1').answer).toBe('acceptable');
    });

    const [late] = calls;
    expect(late && store.apply(late)).toBe('answer_save_outdated');
    await readAgain();

    expect(store.rowOf('wq1').answer).toBe('acceptable');
    expect(option(ro.question.answers.acceptable)).toBeChecked();
    expect(within(question).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows nothing when the server already has a newer save of this tab', async () => {
    const { user, option, store, question } = await openQuestion({
      interrupt: (call) => {
        store.rowOf('wq1').answer = 'acceptable';
        store.rowOf('wq1').version = 3;
        return Promise.resolve(
          call.p_answer === 'problem'
            ? postgrestErrorResponse('P0001', 'answer_save_outdated', 400)
            : undefined,
        );
      },
    });

    await user.click(option(ro.question.answers.problem));

    await waitFor(() => {
      expect(option(ro.question.answers.acceptable)).toBeChecked();
    });
    expect(within(question).queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText(roCommon.errors.reasons.answer_save_outdated)).toBeNull();
  });

  it('asks what stays when another tab changed the answer, and saves the own version', async () => {
    const { user, option, store, question, submissions } = await openQuestion();
    store.changeElsewhere('acceptable', 'Zgârietură.');

    await user.click(option(ro.question.answers.problem));

    expect(await within(question).findByText(ro.question.changed.text)).toBeInTheDocument();
    expect(
      await screen.findByText(ro.question.changed.toast.replace('{{number}}', '01')),
    ).toBeInTheDocument();
    expect(
      await within(question).findByText(
        ro.question.changed.savedAnswer.replace('{{answer}}', ro.question.answers.acceptable),
      ),
    ).toBeInTheDocument();
    expect(
      within(question).getByText(ro.question.changed.savedNote.replace('{{note}}', 'Zgârietură.')),
    ).toBeInTheDocument();
    expect(option(ro.question.answers.problem)).toBeChecked();
    expect(store.rowOf('wq1').answer).toBe('acceptable');
    expect(screen.getByRole('button', { name: ro.aside.submit })).toBeDisabled();
    expect(
      screen.getByRole('link', { name: ro.aside.changed.replace('{{number}}', '01') }),
    ).toBeInTheDocument();

    await user.click(within(question).getByRole('button', { name: ro.question.changed.keepOwn }));
    await waitFor(() => {
      expect(store.rowOf('wq1')).toMatchObject({ answer: 'problem', note: '', version: 3 });
    });
    await waitFor(() => {
      expect(within(question).queryByText(ro.question.changed.text)).not.toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: ro.aside.submit })).toBeEnabled();
    expect(submissions).toEqual([]);
  });

  it('takes the saved answer and note without sending anything', async () => {
    const { user, option, store, question, calls } = await openQuestion();
    store.changeElsewhere('acceptable', 'Zgârietură.');
    await user.click(option(ro.question.answers.problem));

    await user.click(
      await within(question).findByRole('button', { name: ro.question.changed.takeSaved }),
    );

    expect(option(ro.question.answers.acceptable)).toBeChecked();
    expect(within(question).getByRole('textbox', { name: ro.question.noteLabel })).toHaveValue(
      'Zgârietură.',
    );
    expect(within(question).queryByText(ro.question.changed.text)).not.toBeInTheDocument();
    await new Promise((resolve) => {
      setTimeout(resolve, 1000);
    });
    expect(calls).toHaveLength(1);
    expect(store.rowOf('wq1')).toMatchObject({ answer: 'acceptable', note: 'Zgârietură.' });
  });

  it('shows a note changed elsewhere after a new read and does not overwrite it', async () => {
    const { user, option, store, question, readAgain } = await openQuestion();
    store.changeElsewhere('good', 'Zgârietură.');
    await readAgain();

    expect(
      await within(question).findByRole('textbox', { name: ro.question.noteLabel }),
    ).toHaveValue('Zgârietură.');
    await user.click(option(ro.question.answers.acceptable));
    await waitFor(() => {
      expect(store.rowOf('wq1')).toMatchObject({ answer: 'acceptable', note: 'Zgârietură.' });
    });
  });

  it('keeps the base of a note being written when the page reads again', async () => {
    const { user, store, question, readAgain } = await openQuestion();
    await user.click(within(question).getByRole('button', { name: ro.question.addNote }));
    const note = within(question).getByRole('textbox', { name: ro.question.noteLabel });
    await user.type(note, 'Aici');
    store.changeElsewhere('good', 'Dincolo');
    await readAgain();
    await user.tab();

    expect(await within(question).findByText(ro.question.changed.text)).toBeInTheDocument();
    expect(note).toHaveValue('Aici');
    expect(store.rowOf('wq1').note).toBe('Dincolo');
  });

  it('offers a retry for the last of three quick choices even when it repeats the first', async () => {
    let release: (() => void) | undefined;
    const { user, option, store, question, calls } = await openQuestion({
      interrupt: async (_call, count) => {
        if (count === 1) {
          await new Promise<void>((resolve) => {
            release = resolve;
          });
        }
        return count === 3 ? HttpResponse.error() : undefined;
      },
    });

    await user.click(option(ro.question.answers.acceptable));
    await user.click(option(ro.question.answers.problem));
    await user.click(option(ro.question.answers.acceptable));
    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });
    release?.();

    expect(await within(question).findByText(ro.question.unsaved.answer)).toBeInTheDocument();
    expect(option(ro.question.answers.acceptable)).toBeChecked();
    expect(store.rowOf('wq1').answer).toBe('problem');
  });
});
