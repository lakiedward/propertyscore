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
  p_changes_requested_at?: string;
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

function requestIn(call: unknown) {
  return typeof call === 'object' && call !== null && 'p_changes_requested_at' in call
    ? call.p_changes_requested_at
    : undefined;
}

const POINTS: Record<string, number> = { good: 10, acceptable: 7, problem: 3 };

function progressOf(rows: readonly StoredAnswer[], missingMedia: number) {
  const graded = rows.flatMap(({ answer }) => POINTS[answer] ?? []);
  return {
    answered: rows.length,
    total: rows.length,
    photos: 1,
    videos: 0,
    missing_media: missingMedia,
    score: graded.length === 0 ? null : graded.reduce((sum, item) => sum + item) / graded.length,
    categories: [],
  };
}

const REQUESTED = {
  ...OPEN,
  status: 'completed',
  review_status: 'changes_requested',
  submitted_at: '2026-11-26T09:00:00.000Z',
  changes_requested_at: '2026-11-26T10:00:00.000Z',
} as const;

const OTHER_REQUEST_AT = '2026-11-26T11:00:00.123456+00:00';

const FLOWS = [
  { name: 'the first submission', overrides: OPEN, action: ro.aside.submit },
  { name: 'a resubmission', overrides: REQUESTED, action: ro.resubmit.action },
];

type Interrupt = (call: SaveCall, count: number) => Promise<Response | undefined> | undefined;

type QuestionOptions = {
  interrupt?: Interrupt;
  overrides?: Partial<WorkspaceInspection>;
  photos?: number;
};

async function openQuestion(options: QuestionOptions = {}) {
  let inspection = buildWorkspaceInspection(options.overrides ?? OPEN);
  const store = answerStore();
  const calls: SaveCall[] = [];
  const submissions: unknown[] = [];
  const network = { saves: true, answers: true, progress: true, photos: options.photos };
  let reading: Promise<void> | undefined;
  const isOtherRequest = (call: unknown) =>
    inspection.review_status === 'changes_requested' &&
    requestIn(call) !== inspection.changes_requested_at;
  const mediaMissing = () =>
    network.photos === 0 && store.rowOf('wq1').answer !== 'not_applicable' ? 1 : 0;
  server.use(
    http.post(supabaseUrl('/rest/v1/rpc/inspector_workspace'), () =>
      HttpResponse.json([inspection]),
    ),
    http.get(supabaseUrl('/rest/v1/inspection_answers'), async () => {
      const rows = structuredClone(store.rows());
      await reading;
      return network.answers ? HttpResponse.json(rows) : HttpResponse.error();
    }),
    http.get(supabaseUrl('/rest/v1/inspection_media'), () =>
      HttpResponse.json(
        network.photos
          ? [
              {
                id: 'm1',
                question_id: 'wq1',
                kind: 'photo',
                path: `${inspection.id}/question/photo-1.webp`,
                created_at: OPEN.started_at,
              },
            ]
          : [],
      ),
    ),
    http.post(supabaseUrl('/rest/v1/rpc/save_inspection_answer'), async ({ request }) => {
      const call: unknown = await request.json();
      if (!isSaveCall(call)) {
        return postgrestErrorResponse('P0001', 'answer_order_invalid', 400);
      }
      if (!network.saves) {
        return HttpResponse.error();
      }
      calls.push(call);
      const interrupted = await options.interrupt?.(call, calls.length);
      if (interrupted) {
        return interrupted;
      }
      if (isOtherRequest(call)) {
        return postgrestErrorResponse('P0001', 'review_request_changed', 400);
      }
      const result = store.apply(call);
      return typeof result === 'number'
        ? HttpResponse.json(result)
        : postgrestErrorResponse('P0001', result, 400);
    }),
    http.post(supabaseUrl('/rest/v1/rpc/submit_inspection'), async ({ request }) => {
      submissions.push(await request.json());
      inspection = buildWorkspaceInspection({ ...REQUESTED, review_status: 'submitted' });
      return new HttpResponse(null, { status: 204 });
    }),
    http.post(supabaseUrl('/rest/v1/rpc/resubmit_inspection'), async ({ request }) => {
      const call: unknown = await request.json();
      if (isOtherRequest(call)) {
        return postgrestErrorResponse('P0001', 'review_request_changed', 400);
      }
      submissions.push(call);
      inspection = buildWorkspaceInspection({ ...REQUESTED, review_status: 'submitted' });
      return new HttpResponse(null, { status: 204 });
    }),
    http.post(supabaseUrl('/rest/v1/rpc/inspection_progress'), () =>
      network.progress
        ? HttpResponse.json(progressOf(store.rows(), mediaMissing()))
        : HttpResponse.error(),
    ),
    ...workspaceHandlers({
      inspection,
      consent: { language: 'ro', signer_name: 'D. Popescu', signed_at: OPEN.started_at },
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
    network,
    question,
    holdReads: () => {
      let release: (() => void) | undefined;
      reading = new Promise<void>((resolve) => {
        release = resolve;
      });
      return () => {
        reading = undefined;
        release?.();
      };
    },
    changeInspection: (next: Partial<WorkspaceInspection>) => {
      inspection = buildWorkspaceInspection(next);
    },
    option: (name: string) => within(question).getByRole('radio', { name }),
    readAgain: () =>
      act(() =>
        queryClient.invalidateQueries({
          queryKey: fieldInspectionQueries.workspace(inspection.id).queryKey,
        }),
      ),
  };
}

function lostAt(numbers: string) {
  return ro.changes.lost.replace('{{numbers}}', numbers);
}

function gradeChanged(from: string, to: string) {
  return ro.aside.gradeChanged.replace('{{from}}', from).replace('{{to}}', to);
}

describe.each(FLOWS)(
  'the grade seen before $name',
  { timeout: 20_000 },
  ({ overrides, action }) => {
    const send = () => screen.findByRole('button', { name: action });
    const confirm = () =>
      screen.findByRole('alertdialog').then((dialog) =>
        within(dialog).getByRole('button', {
          name: action === ro.aside.submit ? ro.confirm.confirm : ro.resubmit.action,
        }),
      );

    afterEach(() => {
      toast.dismiss();
    });

    it('is shown again when an unsaved answer changes it, then sent once', async () => {
      const { user, network, option, question, submissions, store } = await openQuestion({
        overrides,
      });
      await screen.findByText('10,0');
      network.saves = false;
      await user.click(option(ro.question.answers.problem));
      await within(question).findByText(ro.question.unsaved.answer);

      network.saves = true;
      await user.click(await send());
      expect(await screen.findByText(gradeChanged('10,0', '6,5'))).toBeInTheDocument();
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(store.rowOf('wq1').answer).toBe('problem');
      expect(submissions).toEqual([]);

      await user.click(await send());
      await user.dblClick(await confirm());
      await waitFor(() => {
        expect(submissions).toHaveLength(1);
      });
    });

    it('is not repeated when only a note was lost', async () => {
      const { user, network, question, submissions, store } = await openQuestion({ overrides });
      await screen.findByText('10,0');
      network.saves = false;
      await user.click(within(question).getByRole('button', { name: ro.question.addNote }));
      await user.type(within(question).getByRole('textbox', { name: ro.question.noteLabel }), 'Ok');
      await user.tab();
      await within(question).findByText(ro.question.unsaved.note);

      network.saves = true;
      await user.click(await send());
      await user.click(await confirm());
      await waitFor(() => {
        expect(submissions).toHaveLength(1);
      });
      expect(store.rowOf('wq1').note).toBe('Ok');
    });

    it('stops everything when it cannot be read again', async () => {
      const { user, network, submissions } = await openQuestion({ overrides });
      await screen.findByText('10,0');
      network.progress = false;

      await user.click(await send());
      expect(
        await screen.findByText(ro.aside.gradeUnread, {}, { timeout: 10_000 }),
      ).toBeInTheDocument();
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(submissions).toEqual([]);
    });

    it('gives way to what is missing when an answer now needs a photo', async () => {
      const { user, network, option, question, submissions, store } = await openQuestion({
        overrides,
        photos: 0,
        interrupt: () => undefined,
      });
      await user.click(option(ro.question.answers.not_applicable));
      await waitFor(async () => {
        expect(await send()).toBeEnabled();
      });
      network.saves = false;
      await user.click(option(ro.question.answers.good));
      await within(question).findByText(ro.question.unsaved.answer);

      network.saves = true;
      await user.click(await send());
      await waitFor(() => {
        expect(store.rowOf('wq1').answer).toBe('good');
      });
      expect(await screen.findByText(ro.aside.missingTitle)).toBeInTheDocument();
      expect(await send()).toBeDisabled();
      expect(submissions).toEqual([]);
    });

    it('is checked once more when it changes while the dialog is open', async () => {
      const { user, submissions, store } = await openQuestion({ overrides });
      await screen.findByText('10,0');
      await user.click(await send());
      const button = await confirm();
      store.changeElsewhere('problem', '');
      await user.click(button);

      if (action === ro.aside.submit) {
        const dialog = await screen.findByRole('alertdialog', { name: ro.confirm.heldTitle });
        expect(dialog).toHaveTextContent(ro.confirm.heldText);
        expect(dialog.textContent).not.toMatch(/\d/u);
        expect(within(dialog).getAllByRole('button')).toHaveLength(1);
        await user.click(within(dialog).getByRole('button', { name: ro.confirm.back }));
      }
      expect(await screen.findByText(gradeChanged('10,0', '6,5'))).toBeInTheDocument();
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(submissions).toEqual([]);

      await user.click(await send());
      await user.click(await confirm());
      await waitFor(() => {
        expect(submissions).toHaveLength(1);
      });
    });
  },
);

describe('sending while something else changes', { timeout: 20_000 }, () => {
  afterEach(() => {
    toast.dismiss();
  });

  it('keeps a newer saved answer when the save started by the button fails', async () => {
    let release: (() => void) | undefined;
    const { user, network, option, question, store, calls, submissions } = await openQuestion({
      interrupt: async (_call, count) => {
        if (count === 1) {
          await new Promise<void>((resolve) => {
            release = resolve;
          });
          return HttpResponse.error();
        }
        return undefined;
      },
    });
    network.saves = false;
    await user.click(option(ro.question.answers.problem));
    await within(question).findByText(ro.question.unsaved.answer);
    network.saves = true;

    await user.click(await screen.findByRole('button', { name: ro.aside.submit }));
    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });
    await user.click(option(ro.question.answers.acceptable));
    await waitFor(() => {
      expect(store.rowOf('wq1').answer).toBe('acceptable');
    });
    release?.();

    expect(await screen.findByText(gradeChanged('10,0', '8,5'))).toBeInTheDocument();
    expect(option(ro.question.answers.acceptable)).toBeChecked();
    expect(within(question).queryByText(ro.question.unsaved.answer)).not.toBeInTheDocument();
    expect(store.rowOf('wq1')).toMatchObject({ answer: 'acceptable', version: 2 });
    expect(submissions).toEqual([]);
  });

  it('does not open the confirmation by itself when a new request arrives', async () => {
    const { user, changeInspection, readAgain, submissions } = await openQuestion({
      overrides: REQUESTED,
    });
    await screen.findByText('10,0');
    await user.click(await screen.findByRole('button', { name: ro.resubmit.action }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: ro.resubmit.action }));
    await screen.findByText(ro.submitted.text);

    changeInspection({ ...REQUESTED, changes_requested_at: '2026-11-26T11:00:00.000Z' });
    await readAgain();

    await user.click(await screen.findByRole('button', { name: ro.changes.show }));
    expect(await screen.findByRole('button', { name: ro.resubmit.action })).toBeEnabled();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(submissions).toHaveLength(1);
  });

  it('shows another request before anything is saved or sent for it', async () => {
    const { user, network, option, question, calls, changeInspection, submissions, store } =
      await openQuestion({ overrides: REQUESTED });
    await screen.findByText('10,0');
    network.saves = false;
    await user.click(option(ro.question.answers.problem));
    await within(question).findByText(ro.question.unsaved.answer);
    network.saves = true;
    changeInspection({ ...REQUESTED, changes_requested_at: OTHER_REQUEST_AT });

    await user.click(await screen.findByRole('button', { name: ro.resubmit.action }));

    const show = await screen.findByRole('button', { name: ro.changes.show });
    expect(show).toHaveFocus();
    expect(screen.getByText(ro.changes.another)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: ro.resubmit.action })).not.toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(calls).toEqual([]);
    expect(store.rowOf('wq1').answer).toBe('good');

    await user.click(show);
    expect(screen.getByRole('region', { name: ro.changes.title })).toHaveFocus();
    expect(screen.getByText(lostAt('01'))).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: ro.resubmit.action }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: ro.resubmit.action }));
    await waitFor(() => {
      expect(submissions.map(requestIn)).toEqual([OTHER_REQUEST_AT]);
    });
  });

  it('does not carry a note being written into another request', async () => {
    const { user, question, calls, changeInspection, readAgain, store } = await openQuestion({
      overrides: REQUESTED,
    });
    await screen.findByText('10,0');
    await user.click(within(question).getByRole('button', { name: ro.question.addNote }));
    await user.type(
      within(question).getByRole('textbox', { name: ro.question.noteLabel }),
      'Veche',
    );
    changeInspection({ ...REQUESTED, changes_requested_at: OTHER_REQUEST_AT });
    await readAgain();

    expect(await screen.findByText(lostAt('01'))).toBeInTheDocument();
    expect(
      await screen.findByText(ro.changes.lostNow.replace('{{number}}', '01')),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: ro.changes.show })).not.toHaveFocus();
    await new Promise((resolve) => {
      setTimeout(resolve, 1000);
    });
    expect(calls).toEqual([]);
    expect(store.rowOf('wq1').note).toBe('');
  });

  it('does not count as lost a save that reached the server in time', async () => {
    let release: (() => void) | undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const context = await openQuestion({
      overrides: REQUESTED,
      interrupt: async (call) => {
        const version = context.store.apply(call);
        await held;
        return HttpResponse.json(version);
      },
    });
    const { user, option, changeInspection, readAgain } = context;
    await screen.findByText('10,0');
    await user.click(option(ro.question.answers.problem));
    changeInspection({ ...REQUESTED, changes_requested_at: OTHER_REQUEST_AT });
    await readAgain();
    await screen.findByRole('button', { name: ro.changes.show });
    release?.();

    await waitFor(() => {
      expect(screen.queryByText(lostAt('01'))).not.toBeInTheDocument();
    });
    expect(screen.getByRole('radio', { name: ro.question.answers.problem })).toBeChecked();
  });

  it('shows the closed request when it was withdrawn before the button was pressed', async () => {
    const { user, changeInspection, submissions } = await openQuestion({ overrides: REQUESTED });
    await screen.findByText('10,0');
    changeInspection({ ...REQUESTED, review_status: 'submitted' });

    await user.click(await screen.findByRole('button', { name: ro.resubmit.action }));

    expect(await screen.findByText(ro.withdrawn.title)).toBeInTheDocument();
    expect(submissions).toEqual([]);
  });

  it('says that the changed request could not be loaded, then shows it on the next try', async () => {
    const { user, network, changeInspection, submissions } = await openQuestion({
      overrides: REQUESTED,
    });
    await screen.findByText('10,0');
    changeInspection({ ...REQUESTED, changes_requested_at: OTHER_REQUEST_AT });
    network.answers = false;

    await user.click(await screen.findByRole('button', { name: ro.resubmit.action }));
    expect(await screen.findByText(ro.changes.unread, {}, { timeout: 10_000 })).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();

    network.answers = true;
    await user.click(screen.getByRole('button', { name: ro.resubmit.action }));
    expect(await screen.findByRole('button', { name: ro.changes.show })).toBeInTheDocument();
    expect(submissions).toEqual([]);
  });

  it('shows another request that arrives while the confirmation is open', async () => {
    const { user, changeInspection, submissions } = await openQuestion({ overrides: REQUESTED });
    await screen.findByText('10,0');
    await user.click(await screen.findByRole('button', { name: ro.resubmit.action }));
    const dialog = await screen.findByRole('alertdialog');
    changeInspection({ ...REQUESTED, changes_requested_at: OTHER_REQUEST_AT });

    await user.click(within(dialog).getByRole('button', { name: ro.resubmit.action }));

    const show = await screen.findByRole('button', { name: ro.changes.show });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(show).toHaveFocus();
    });
    expect(submissions).toEqual([]);
  });

  it('leaves the focus alone when one more request is found after the first was opened', async () => {
    let release: (() => void) | undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let reads = 0;
    const { user, changeInspection, readAgain, store } = await openQuestion({
      overrides: REQUESTED,
    });
    await screen.findByText('10,0');
    await user.click(await screen.findByRole('button', { name: ro.resubmit.action }));
    const dialog = await screen.findByRole('alertdialog');
    server.use(
      http.get(supabaseUrl('/rest/v1/inspection_answers'), async () => {
        reads += 1;
        if (reads === 2) {
          await held;
        }
        return HttpResponse.json(store.rows());
      }),
    );
    changeInspection({ ...REQUESTED, changes_requested_at: OTHER_REQUEST_AT });
    await user.click(within(dialog).getByRole('button', { name: ro.resubmit.action }));
    await user.click(await screen.findByRole('button', { name: ro.changes.show }));
    await waitFor(() => {
      expect(reads).toBe(2);
    });
    release?.();
    expect(await screen.findByRole('button', { name: ro.resubmit.action })).toBeEnabled();
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 200);
      });
    });

    changeInspection({ ...REQUESTED, changes_requested_at: '2026-11-26T12:00:00.000Z' });
    await readAgain();

    expect(await screen.findByRole('button', { name: ro.changes.show })).not.toHaveFocus();
  });

  it('shows another request when the server refuses a late save', async () => {
    const { user, option, changeInspection, store } = await openQuestion({ overrides: REQUESTED });
    await screen.findByText('10,0');
    changeInspection({ ...REQUESTED, changes_requested_at: OTHER_REQUEST_AT });

    await user.click(option(ro.question.answers.problem));

    expect(await screen.findByRole('button', { name: ro.changes.show })).toBeInTheDocument();
    expect(
      await screen.findByText(ro.changes.lostNow.replace('{{number}}', '01')),
    ).toBeInTheDocument();
    expect(store.rowOf('wq1').answer).toBe('good');
    await waitFor(() => {
      expect(option(ro.question.answers.good)).toBeChecked();
    });
  });

  it('shows the answers behind a grade changed on another phone', async () => {
    const { user, option, store, submissions } = await openQuestion({ overrides: REQUESTED });
    await screen.findByText('10,0');
    store.changeElsewhere('problem', '');

    await user.click(await screen.findByRole('button', { name: ro.resubmit.action }));

    expect(await screen.findByText(gradeChanged('10,0', '6,5'))).toBeInTheDocument();
    await waitFor(() => {
      expect(option(ro.question.answers.problem)).toBeChecked();
    });
    expect(submissions).toEqual([]);
  });

  it('says what is missing when the photo was removed elsewhere', async () => {
    const { user, network, submissions } = await openQuestion({ photos: 1 });
    await screen.findByText('10,0');
    expect(screen.queryByText(ro.aside.missingTitle)).not.toBeInTheDocument();
    network.photos = 0;

    await user.click(await screen.findByRole('button', { name: ro.aside.submit }));

    expect(await screen.findByText(ro.aside.missingTitle)).toBeInTheDocument();
    expect(
      await screen.findByRole('link', {
        name: ro.aside.missingMedia_one.replace('{{count}}', '1'),
      }),
    ).toBeInTheDocument();
    expect(await screen.findByText(ro.question.missingPhoto)).toBeInTheDocument();
    expect(submissions).toEqual([]);
  });
});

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
    const { user, calls, option, store, question, readAgain } = await openQuestion({
      interrupt: (_call, count) => (count === 1 ? new Promise(() => undefined) : undefined),
    });
    vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(abandon.signal);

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

  it('shows the other version when the answer to the own save comes late', async () => {
    let release: (() => void) | undefined;
    const { user, option, store, question, readAgain } = await openQuestion({
      interrupt: async (call, count) => {
        if (count > 1) {
          return undefined;
        }
        const version = store.apply(call);
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        return HttpResponse.json(version);
      },
    });
    await user.click(option(ro.question.answers.acceptable));
    await waitFor(() => {
      expect(store.rowOf('wq1').version).toBe(2);
    });
    store.changeElsewhere('problem', 'De pe telefon.');
    await readAgain();
    release?.();

    await waitFor(() => {
      expect(option(ro.question.answers.problem)).toBeChecked();
    });
    const note = await within(question).findByRole('textbox', { name: ro.question.noteLabel });
    expect(note).toHaveValue('De pe telefon.');
    await user.type(note, ' Și de aici.');
    await user.tab();
    await waitFor(() => {
      expect(store.rowOf('wq1')).toMatchObject({
        answer: 'problem',
        note: 'De pe telefon. Și de aici.',
      });
    });
  });

  it('offers the choice only with what was read after the refusal', async () => {
    const { user, network, option, store, question, holdReads } = await openQuestion();
    store.changeElsewhere('acceptable', 'De pe telefon.');
    network.saves = false;
    await user.click(option(ro.question.answers.problem));
    const retry = await within(question).findByRole('button', { name: roCommon.actions.retry });
    network.saves = true;
    const release = holdReads();
    await user.click(retry);

    expect(await within(question).findByText(ro.question.changed.text)).toBeInTheDocument();
    expect(
      within(question).queryByRole('button', { name: ro.question.changed.keepOwn }),
    ).not.toBeInTheDocument();
    release();

    expect(
      await within(question).findByText(
        ro.question.changed.savedNote.replace('{{note}}', 'De pe telefon.'),
      ),
    ).toBeInTheDocument();
    await user.click(within(question).getByRole('button', { name: ro.question.changed.takeSaved }));
    expect(within(question).getByRole('textbox', { name: ro.question.noteLabel })).toHaveValue(
      'De pe telefon.',
    );
    expect(option(ro.question.answers.acceptable)).toBeChecked();
  });

  it('shows the answer changed elsewhere together with the same note', async () => {
    const { user, option, store, question } = await openQuestion();
    await user.click(within(question).getByRole('button', { name: ro.question.addNote }));
    store.changeElsewhere('problem', 'Fisură.');
    await user.type(
      within(question).getByRole('textbox', { name: ro.question.noteLabel }),
      'Fisură.',
    );
    await user.tab();

    await waitFor(() => {
      expect(option(ro.question.answers.problem)).toBeChecked();
    });
    expect(within(question).queryByText(ro.question.changed.text)).not.toBeInTheDocument();
  });

  it('says that the saved answer could not be read', async () => {
    const { user, network, option, store, question } = await openQuestion();
    store.changeElsewhere('acceptable', '');
    network.answers = false;
    await user.click(option(ro.question.answers.problem));

    expect(
      await within(question).findByText(ro.question.changed.loadError, {}, { timeout: 10_000 }),
    ).toBeInTheDocument();
    network.answers = true;
    await user.click(within(question).getByRole('button', { name: roCommon.actions.retry }));
    expect(
      await within(question).findByRole('button', { name: ro.question.changed.keepOwn }),
    ).toBeInTheDocument();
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
