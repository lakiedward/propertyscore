import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Toaster } from '@/components/ui/sonner';
import roCommon from '@/i18n/locales/ro/common.json';
import ro from '@/i18n/locales/ro/inspectionReview.json';
import { signedInAs } from '@/test/factories/auth';
import { buildReviewDetail } from '@/test/factories/inspection-review';
import { REVIEW_PHOTO, reviewDetailHandlers } from '@/test/msw/handlers/inspection-review';
import { postgrestErrorResponse } from '@/test/msw/postgrest-error';
import { server } from '@/test/msw/server';
import { supabaseUrl } from '@/test/msw/supabase-url';
import { renderAppRoute } from '@/test/render';

const PATH = '/admin/inspections/d1000000-0000-4000-8000-000000000001?tab=submitted';

const openPage = () => renderAppRoute(PATH, { auth: signedInAs('admin') });

const addNoteName = ro.question.addNoteTo.replace('{{number}}', '01');
const noteName = ro.question.noteLabel.replace('{{number}}', '01');

async function openFirstCategory(user: Awaited<ReturnType<typeof openPage>>['user']) {
  await user.click(await screen.findByRole('button', { name: /Structură/u }));
}

describe('InspectionReviewPage', { timeout: 30_000 }, () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  it('shows the figures first and the answers only after a category is opened', async () => {
    server.use(...reviewDetailHandlers());
    const { user } = await openPage();

    const summary = await screen.findByRole('region', { name: ro.summary.label });
    expect(summary).toHaveTextContent('8,5');
    expect(summary).toHaveTextContent('1/2');
    expect(screen.queryByText('Fisură lungă lângă geam')).not.toBeInTheDocument();

    await openFirstCategory(user);

    expect(screen.getByText('Fisură lungă lângă geam')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Fotografia 1, întrebarea 01' })).toBeInTheDocument();
  });

  it('approves only with the personal data check and then shows the state from the server', async () => {
    let review = buildReviewDetail();
    let sent: unknown = null;
    server.use(
      http.post(supabaseUrl('/rest/v1/rpc/approve_inspection'), async ({ request }) => {
        sent = await request.json();
        review = buildReviewDetail({
          review_status: 'approved',
          review_version: 2,
          approved_at: '2026-12-23T10:00:00.000Z',
          approved_by_name: 'Radu Marin',
        });
        return new HttpResponse(null, { status: 204 });
      }),
      ...reviewDetailHandlers({ getReview: () => review }),
    );
    const { user } = await openPage();

    const approve = await screen.findByRole('button', { name: ro.approve.action });
    await waitFor(() => {
      expect(approve).toBeEnabled();
    });
    await user.click(approve);
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: ro.approve.confirm }));
    expect(
      await within(dialog).findByText(roCommon.errors.reasons.content_check_required),
    ).toBeInTheDocument();
    expect(sent).toBeNull();

    await user.click(within(dialog).getByRole('checkbox', { name: ro.approve.check }));
    await user.click(within(dialog).getByRole('button', { name: ro.approve.confirm }));

    expect(await screen.findByText(/Radu Marin/u)).toBeInTheDocument();
    expect(sent).toEqual({
      p_inspection_id: review.id,
      p_review_version: 1,
      p_is_content_checked: true,
    });
    expect(screen.queryByRole('button', { name: ro.approve.action })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: ro.sendBack.action })).not.toBeInTheDocument();
  });

  it('collects the notes, keeps them when a category closes and sends them once', async () => {
    let review = buildReviewDetail();
    const sent: unknown[] = [];
    server.use(
      http.post(supabaseUrl('/rest/v1/rpc/request_inspection_changes'), async ({ request }) => {
        sent.push(await request.json());
        review = buildReviewDetail({ review_status: 'changes_requested', review_version: 2 });
        return new HttpResponse(null, { status: 204 });
      }),
      ...reviewDetailHandlers({ getReview: () => review }),
    );
    const { user } = await openPage();

    await openFirstCategory(user);
    await user.click(screen.getByRole('button', { name: addNoteName }));
    await user.type(screen.getByRole('textbox', { name: noteName }), 'Refă poza');
    await openFirstCategory(user);
    await openFirstCategory(user);
    expect(screen.getByRole('textbox', { name: noteName })).toHaveValue('Refă poza');

    await user.click(screen.getByRole('button', { name: 'Trimite înapoi (1)' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Refă poza')).toBeInTheDocument();
    await user.type(within(dialog).getByRole('textbox', { name: ro.sendBack.general }), 'Baia');
    await user.click(within(dialog).getByRole('button', { name: ro.sendBack.confirm }));

    expect(await screen.findByRole('button', { name: ro.withdraw.action })).toBeInTheDocument();
    expect(screen.getByText(ro.summary.provisionalScore)).toBeInTheDocument();
    expect(sent).toEqual([
      {
        p_inspection_id: review.id,
        p_review_version: 1,
        p_notes: [
          { question_id: 'wq1', body: 'Refă poza' },
          { question_id: null, body: 'Baia' },
        ],
      },
    ]);
    expect(screen.queryByText(ro.unsent.title)).not.toBeInTheDocument();
  });

  it('keeps the sent notes in the dialog, without an error, until the page is up to date', async () => {
    const heldReloads: (() => void)[] = [];
    let isSent = false;
    server.use(
      http.post(supabaseUrl('/rest/v1/rpc/request_inspection_changes'), () => {
        isSent = true;
        return new HttpResponse(null, { status: 204 });
      }),
      http.post(supabaseUrl('/rest/v1/rpc/admin_inspection_review'), async () => {
        if (!isSent) {
          return HttpResponse.json(buildReviewDetail());
        }
        await new Promise<void>((resolve) => {
          heldReloads.push(resolve);
        });
        return HttpResponse.json(
          buildReviewDetail({ review_status: 'changes_requested', review_version: 2 }),
        );
      }),
      ...reviewDetailHandlers(),
    );
    const { user } = await openPage();

    await user.click(await screen.findByRole('button', { name: ro.sendBack.action }));
    const dialog = await screen.findByRole('alertdialog');
    const general = within(dialog).getByRole('textbox', { name: ro.sendBack.general });
    await user.type(general, 'Baia');
    await user.click(within(dialog).getByRole('button', { name: ro.sendBack.confirm }));
    await waitFor(() => {
      expect(Object.keys(window.sessionStorage)).toEqual([]);
    });

    expect(within(dialog).getByRole('button', { name: ro.sendBack.pending })).toBeDisabled();
    expect(general).toHaveValue('Baia');
    expect(within(dialog).queryByText(ro.sendBack.empty)).not.toBeInTheDocument();

    heldReloads.forEach((finish) => {
      finish();
    });
    expect(await screen.findByRole('button', { name: ro.withdraw.action })).toBeInTheDocument();
  });

  it('does not send the inspection back without a note', async () => {
    let calls = 0;
    server.use(
      http.post(supabaseUrl('/rest/v1/rpc/request_inspection_changes'), () => {
        calls += 1;
        return new HttpResponse(null, { status: 204 });
      }),
      ...reviewDetailHandlers(),
    );
    const { user } = await openPage();

    await user.click(await screen.findByRole('button', { name: ro.sendBack.action }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: ro.sendBack.confirm }));

    expect(await within(dialog).findByText(ro.sendBack.empty)).toBeInTheDocument();
    expect(calls).toBe(0);
  });

  it('warns about an inactive inspector and does not let the request go out', async () => {
    server.use(
      ...reviewDetailHandlers({
        getReview: () => buildReviewDetail({ is_inspector_active: false }),
      }),
    );
    const { user } = await openPage();

    await user.click(await screen.findByRole('button', { name: ro.sendBack.action }));
    const dialog = await screen.findByRole('alertdialog');

    expect(within(dialog).getByText(ro.sendBack.inactive)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: ro.sendBack.confirm })).toBeDisabled();
  });

  it('opens the note ready for typing, brings a removed one back and warns before approving', async () => {
    server.use(...reviewDetailHandlers());
    const { user } = await openPage();
    render(<Toaster />);

    await openFirstCategory(user);
    await user.click(screen.getByRole('button', { name: addNoteName }));
    expect(screen.getByRole('textbox', { name: noteName })).toHaveFocus();
    await user.keyboard('Refă poza');
    await user.click(
      screen.getByRole('button', { name: ro.question.removeNoteFrom.replace('{{number}}', '01') }),
    );
    expect(screen.queryByRole('textbox', { name: noteName })).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: ro.question.undoRemove }));
    expect(screen.getByRole('textbox', { name: noteName })).toHaveValue('Refă poza');

    await user.click(screen.getByRole('button', { name: ro.approve.action }));
    const dialog = await screen.findByRole('alertdialog');
    expect(
      within(dialog).getByText(ro.approve.unsent_one.replace('{{count}}', '1')),
    ).toBeInTheDocument();
  });

  it('reloads and keeps the written notes when another admin decided first', async () => {
    let review = buildReviewDetail();
    server.use(
      http.post(supabaseUrl('/rest/v1/rpc/request_inspection_changes'), () => {
        review = buildReviewDetail({
          review_status: 'approved',
          review_version: 2,
          approved_at: '2026-12-23T10:00:00.000Z',
          approved_by_name: 'Radu Marin',
        });
        return postgrestErrorResponse('P0001', 'inspection_review_changed', 400);
      }),
      ...reviewDetailHandlers({ getReview: () => review }),
    );
    const { user } = await openPage();

    await user.click(await screen.findByRole('button', { name: ro.sendBack.action }));
    const dialog = await screen.findByRole('alertdialog');
    await user.type(within(dialog).getByRole('textbox', { name: ro.sendBack.general }), 'Baia');
    await user.click(within(dialog).getByRole('button', { name: ro.sendBack.confirm }));

    expect(await screen.findByText(ro.unsent.title)).toBeInTheDocument();
    expect(screen.getByText('Baia')).toBeInTheDocument();
    expect(screen.getByText(/Radu Marin/u)).toBeInTheDocument();
  });

  it('keeps the dialog and the text after a failed request', async () => {
    server.use(
      http.post(supabaseUrl('/rest/v1/rpc/request_inspection_changes'), () =>
        postgrestErrorResponse('XX000', 'boom', 500),
      ),
      ...reviewDetailHandlers(),
    );
    const { user } = await openPage();

    await user.click(await screen.findByRole('button', { name: ro.sendBack.action }));
    const dialog = await screen.findByRole('alertdialog');
    const general = within(dialog).getByRole('textbox', { name: ro.sendBack.general });
    await user.type(general, 'Baia');
    await user.click(within(dialog).getByRole('button', { name: ro.sendBack.confirm }));

    expect(await within(dialog).findByText(roCommon.errors.unknown)).toBeInTheDocument();
    expect(general).toHaveValue('Baia');
  });

  it('blocks the approval while something is missing', async () => {
    server.use(
      ...reviewDetailHandlers({
        getReview: () => buildReviewDetail({ missing: [{ question_id: 'wq1', missing: 'photo' }] }),
      }),
    );
    await openPage();

    expect(await screen.findByText(ro.approve.blocked.missing)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: ro.approve.action })).toBeDisabled();
  });

  it('blocks the approval when a photo did not load', async () => {
    server.use(...reviewDetailHandlers());
    const { user } = await openPage();

    await openFirstCategory(user);
    const image = () =>
      // eslint-disable-next-line testing-library/no-node-access -- the thumbnail is decorative inside its named button
      screen.getByRole('button', { name: 'Fotografia 1, întrebarea 01' }).firstElementChild;
    const thumb = image();
    if (thumb) {
      fireEvent.error(thumb);
    }
    const full = image();
    if (full) {
      fireEvent.error(full);
    }

    expect(await screen.findByText(ro.approve.blocked.mediaFailed)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: ro.approve.action })).toBeDisabled();
  });

  it('opens the pressed photo when an earlier one is missing from the storage', async () => {
    server.use(
      ...reviewDetailHandlers({
        media: ['gone.webp', 'two.webp', 'three.webp'].map((path, index) => ({
          ...REVIEW_PHOTO,
          id: `photo-${String(index)}`,
          path,
        })),
      }),
    );
    const { user } = await openPage();

    await openFirstCategory(user);
    await user.click(await screen.findByRole('button', { name: 'Fotografia 2, întrebarea 01' }));

    const gallery = await screen.findByRole('dialog');
    expect(
      within(gallery).getByRole('img', { name: 'Fotografia 2, întrebarea 01' }),
    ).toBeInTheDocument();
    expect(screen.getByText(ro.approve.blocked.mediaFailed)).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Fotografia 2, întrebarea 01' })).toHaveFocus();
    });
  });

  it('marks the changed questions, filters them and keeps the older rounds', async () => {
    server.use(
      ...reviewDetailHandlers({
        getReview: () =>
          buildReviewDetail({
            resubmitted_at: '2026-12-22T10:00:00.000Z',
            changed_question_ids: ['wq2'],
            notes: [1, 2].map((round) => ({
              id: `n${String(round)}`,
              question_id: null,
              round,
              body: `Observația ${String(round)}`,
              author_name: 'Radu Marin',
              created_at: '2026-12-21T10:00:00.000Z',
            })),
          }),
      }),
    );
    const { user } = await openPage();

    expect(await screen.findByText('Observația 1')).toBeInTheDocument();
    expect(screen.getByText('Observația 2')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: new RegExp(ro.detail.onlyChanged, 'u') }));

    expect(screen.queryByRole('button', { name: /Structură/u })).not.toBeInTheDocument();
    expect(screen.getByRole('article', { name: /Pete sau mucegai/u })).toHaveTextContent(
      ro.question.changed,
    );
  });

  it('asks for the signature only when it is opened', async () => {
    const selects: string[] = [];
    server.events.on('request:start', ({ request }) => {
      if (request.url.includes('/inspection_consents')) {
        selects.push(new URL(request.url).searchParams.get('select') ?? '');
      }
    });
    server.use(...reviewDetailHandlers());
    const { user } = await openPage();

    await user.click(await screen.findByRole('button', { name: ro.agreement.title }));
    expect(screen.getByText('Text semnat')).toBeInTheDocument();
    expect(selects.some((select) => select.includes('signature_path'))).toBe(false);
    await user.click(screen.getByRole('button', { name: ro.agreement.showSignature }));

    expect(await screen.findByRole('img', { name: 'Semnătura: Ion Țurcanu' })).toBeInTheDocument();
    server.events.removeAllListeners();
  });

  it('does not show the notes another admin wrote in the same tab', async () => {
    window.sessionStorage.setItem(
      'private-draft:inspection-review-notes:another-admin:d1000000-0000-4000-8000-000000000001',
      JSON.stringify({ wq1: 'Refă poza' }),
    );
    server.use(...reviewDetailHandlers());
    await openPage();

    expect(await screen.findByRole('button', { name: ro.sendBack.action })).toBeInTheDocument();
  });

  it('withdraws an open request', async () => {
    let review = buildReviewDetail({
      review_status: 'changes_requested',
      review_version: 2,
      changes_requested_at: '2026-12-21T10:00:00.000Z',
    });
    server.use(
      http.post(supabaseUrl('/rest/v1/rpc/withdraw_inspection_changes'), () => {
        review = buildReviewDetail({ review_version: 3 });
        return new HttpResponse(null, { status: 204 });
      }),
      ...reviewDetailHandlers({ getReview: () => review }),
    );
    const { user } = await openPage();

    await user.click(await screen.findByRole('button', { name: ro.withdraw.action }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: ro.withdraw.action }));

    expect(await screen.findByRole('button', { name: ro.approve.action })).toBeInTheDocument();
  });

  it('says to withdraw the request left with an inactive inspector', async () => {
    server.use(
      ...reviewDetailHandlers({
        getReview: () =>
          buildReviewDetail({ review_status: 'changes_requested', is_inspector_active: false }),
      }),
    );
    await openPage();

    const notice = await screen.findByText(ro.inactiveInspector.withdraw);
    expect(within(notice).queryByRole('link')).toBeNull();
    expect(screen.getByRole('button', { name: ro.withdraw.action })).toBeEnabled();
  });

  it.each([
    ['changes_requested', ro.inactiveInspector.reactivateToComplete],
    ['submitted', ro.inactiveInspector.reactivateToSendBack],
  ] as const)(
    'asks to reactivate the inspector when something is missing (%s)',
    async (status, text) => {
      server.use(
        ...reviewDetailHandlers({
          getReview: () =>
            buildReviewDetail({
              review_status: status,
              is_inspector_active: false,
              missing: [{ question_id: 'wq1', missing: 'photo' }],
            }),
        }),
      );
      await openPage();

      const notice = await screen.findByText(
        (_, element) =>
          element?.tagName === 'P' && element.textContent === text.replaceAll(/<\/?users>/gu, ''),
      );
      expect(
        within(notice).getByRole('link', { name: roCommon.panel.admin.nav.users }),
      ).toHaveAttribute('href', expect.stringMatching(/^\/admin\/users/u));
      expect(screen.queryByText(ro.approve.blocked.missing)).toBeNull();
      expect(screen.queryByText(ro.inactiveInspector.withdraw)).toBeNull();
    },
  );

  it('shows no notice while the inspector is active', async () => {
    server.use(
      ...reviewDetailHandlers({
        getReview: () => buildReviewDetail({ review_status: 'changes_requested' }),
      }),
    );
    await openPage();

    expect(await screen.findByRole('button', { name: ro.withdraw.action })).toBeInTheDocument();
    expect(screen.queryByText(ro.inactiveInspector.withdraw)).toBeNull();
  });

  it('says that an unknown inspection does not exist', async () => {
    server.use(
      http.post(supabaseUrl('/rest/v1/rpc/admin_inspection_review'), () =>
        postgrestErrorResponse('P0001', 'inspection_not_found', 400),
      ),
    );
    await openPage();

    expect(await screen.findByText(roCommon.pages.notFound.title)).toBeInTheDocument();
  });
});
