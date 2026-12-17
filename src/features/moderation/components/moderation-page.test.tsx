import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import roCommon from '@/i18n/locales/ro/common.json';
import ro from '@/i18n/locales/ro/moderation.json';
import { signedInAs } from '@/test/factories/auth';
import { moderationListingsResponse, SEEDED_REVIEW_LISTINGS } from '@/test/msw/handlers/moderation';
import { server } from '@/test/msw/server';
import { supabaseUrl } from '@/test/msw/supabase-url';
import { buildReviewListing, toQueueListing } from '@/test/factories/moderation';
import { renderAppRoute } from '@/test/render';
import { BELOW_LG_QUERY } from '@/hooks/use-media-query';
import { matchesQueries, stubMatchMedia } from '@/test/mocks/match-media';
import { QUEUE_PAGE_SIZE } from '../api/moderation.api';
import { QUEUE_HIDDEN_STORAGE_KEY } from '../moderation-status';

vi.mock('@/components/map/map-canvas', () => import('@/test/mocks/map-canvas'));

const [FIRST_LISTING] = SEEDED_REVIEW_LISTINGS;

function captureDecisions() {
  const bodies: unknown[] = [];
  server.use(
    http.post(supabaseUrl('/rest/v1/rpc/decide_listing'), async ({ request }) => {
      bodies.push(await request.json());
      return HttpResponse.json({
        id: 'd1000000-0000-4000-8000-000000000009',
        listing_id: FIRST_LISTING?.id,
        decision: 'approved',
        reasons: [],
        message: null,
        decided_by: null,
        created_at: '2026-11-06T12:00:00.000Z',
      });
    }),
  );
  return bodies;
}

async function openModeration() {
  const view = await renderAppRoute('/admin/listings', { auth: signedInAs('admin') });
  await screen.findByRole('heading', { level: 1, name: roCommon.panel.admin.nav.listings });
  return view;
}

async function tickEveryCheck(user: Awaited<ReturnType<typeof renderAppRoute>>['user']) {
  for (const label of [
    ro.checklist.photos.label,
    ro.checklist.personalData.label,
    ro.checklist.price.label,
    ro.checklist.description.label,
  ]) {
    await user.click(screen.getByRole('checkbox', { name: label }));
  }
}

describe('ModerationPage', { timeout: 20_000 }, () => {
  it('lists the listings waiting for review and opens the first one', async () => {
    await openModeration();

    const queue = screen.getByRole('navigation', { name: ro.queue.label });
    expect(within(queue).getAllByRole('link')).toHaveLength(2);
    expect(
      screen.getByRole('heading', { level: 2, name: FIRST_LISTING?.title }),
    ).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /De verificat/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('approves a listing only after every check is ticked', async () => {
    const bodies = captureDecisions();
    const { user } = await openModeration();

    const approve = screen.getByRole('button', { name: ro.decision.approve });
    expect(approve).toBeDisabled();
    expect(screen.getByText(ro.decision.approveHint)).toBeInTheDocument();

    await tickEveryCheck(user);
    expect(approve).toBeEnabled();
    await user.click(approve);

    await waitFor(() => {
      expect(bodies).toEqual([
        { p_listing_id: FIRST_LISTING?.id, p_decision: 'approved', p_reasons: [], p_message: '' },
      ]);
    });
    expect(
      await screen.findByText(ro.toast.approved.replace('{{title}}', FIRST_LISTING?.title ?? '')),
    ).toBeInTheDocument();
  });

  it('asks for a reason before rejecting and sends the reason with its message', async () => {
    const bodies = captureDecisions();
    const { user } = await openModeration();

    await user.click(screen.getByRole('button', { name: ro.decision.reject }));
    await user.click(screen.getByRole('button', { name: ro.decision.form.rejected.submit }));

    expect(
      await screen.findByText(roCommon.errors.reasons.decision_reason_invalid),
    ).toBeInTheDocument();
    expect(bodies).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: ro.reasons.photos.label }));
    expect(screen.getByLabelText(ro.decision.form.message)).toHaveValue(ro.reasons.photos.message);
    await user.click(screen.getByRole('button', { name: ro.decision.form.rejected.submit }));

    await waitFor(() => {
      expect(bodies).toEqual([
        {
          p_listing_id: FIRST_LISTING?.id,
          p_decision: 'rejected',
          p_reasons: ['photos'],
          p_message: ro.reasons.photos.message,
        },
      ]);
    });
  });

  it('blocks a listing only after the confirmation', async () => {
    const bodies = captureDecisions();
    const { user } = await openModeration();

    await user.click(screen.getByRole('button', { name: ro.decision.block }));
    await user.click(screen.getByRole('button', { name: ro.reasons.duplicate.label }));
    await user.click(screen.getByRole('button', { name: ro.decision.form.blocked.submit }));

    const dialog = await screen.findByRole('alertdialog', { name: ro.decision.confirmBlock.title });
    expect(bodies).toHaveLength(0);
    await user.click(
      within(dialog).getByRole('button', { name: ro.decision.confirmBlock.confirm }),
    );

    await waitFor(() => {
      expect(bodies).toEqual([
        {
          p_listing_id: FIRST_LISTING?.id,
          p_decision: 'blocked',
          p_reasons: ['duplicate'],
          p_message: ro.reasons.duplicate.message,
        },
      ]);
    });
  });

  it('explains when another admin already decided the listing', async () => {
    server.use(
      http.post(supabaseUrl('/rest/v1/rpc/decide_listing'), () =>
        HttpResponse.json(
          { code: 'P0001', message: 'listing_not_pending', details: null, hint: null },
          { status: 400 },
        ),
      ),
    );
    const { user } = await openModeration();

    await tickEveryCheck(user);
    await user.click(screen.getByRole('button', { name: ro.decision.approve }));

    expect(
      await screen.findByText(roCommon.errors.reasons.listing_not_pending),
    ).toBeInTheDocument();
  });

  it('shows the empty state when nothing waits for review', async () => {
    server.use(moderationListingsResponse([]));
    await renderAppRoute('/admin/listings', { auth: signedInAs('admin') });

    expect(await screen.findByText(ro.queue.empty.pending.title)).toBeInTheDocument();
  });

  it('rejects a published listing with a reason and takes it off the site', async () => {
    const published = buildReviewListing({
      status: 'approved',
      title: 'Apartament publicat, Iosefin',
      decided_at: '2026-11-05T10:00:00.000Z',
      decisions: [
        {
          id: 'd2000000-0000-4000-8000-000000000001',
          decision: 'approved',
          reasons: [],
          message: null,
          created_at: '2026-11-05T10:00:00.000Z',
        },
      ],
    });
    server.use(moderationListingsResponse([published]));
    const bodies = captureDecisions();
    const { user } = await renderAppRoute('/admin/listings?status=approved', {
      auth: signedInAs('admin'),
    });

    expect(
      await screen.findByRole('heading', { name: ro.decision.withdrawTitle }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: ro.decision.approve })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: ro.decision.block })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: ro.decision.reject }));
    await user.click(screen.getByRole('button', { name: ro.reasons.photos.label }));
    await user.click(screen.getByRole('button', { name: ro.decision.form.rejected.submit }));

    await waitFor(() => {
      expect(bodies).toEqual([
        {
          p_listing_id: published.id,
          p_decision: 'rejected',
          p_reasons: ['photos'],
          p_message: ro.reasons.photos.message,
        },
      ]);
    });
  });

  it('hides the queue to give the listing the full width and brings it back', async () => {
    window.localStorage.removeItem(QUEUE_HIDDEN_STORAGE_KEY);
    const { user } = await openModeration();
    const count = SEEDED_REVIEW_LISTINGS.length;

    expect(screen.getByRole('navigation', { name: ro.queue.label })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: ro.queue.hide }));

    expect(screen.queryByRole('navigation', { name: ro.queue.label })).not.toBeInTheDocument();
    expect(window.localStorage.getItem(QUEUE_HIDDEN_STORAGE_KEY)).toBe('1');
    expect(screen.getByRole('heading', { name: FIRST_LISTING?.title ?? '' })).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: ro.queue.show.replace('{{count}}', String(count)) }),
    );

    expect(screen.getByRole('navigation', { name: ro.queue.label })).toBeInTheDocument();
    window.localStorage.removeItem(QUEUE_HIDDEN_STORAGE_KEY);
  });

  it('loads the next listings of the queue only when the admin asks for them', async () => {
    const listings = Array.from({ length: QUEUE_PAGE_SIZE + 1 }, () => buildReviewListing());
    server.use(
      http.get(supabaseUrl('/rest/v1/moderation_listings'), ({ request }) => {
        const params = new URL(request.url).searchParams;
        const id = params.get('id')?.replace(/^eq\./, '');
        if (id) {
          return HttpResponse.json(listings.filter((listing) => listing.id === id));
        }
        const offset = Number(params.get('offset') ?? '0');
        const page = listings.slice(offset, offset + QUEUE_PAGE_SIZE).map(toQueueListing);
        const last = offset + page.length - 1;
        return HttpResponse.json(page, {
          headers: {
            'Content-Range': `${String(offset)}-${String(last)}/${String(listings.length)}`,
          },
        });
      }),
    );
    const { user } = await openModeration();
    const queue = screen.getByRole('navigation', { name: ro.queue.label });
    expect(within(queue).getAllByRole('link')).toHaveLength(QUEUE_PAGE_SIZE);

    await user.click(within(queue).getByRole('button', { name: ro.queue.more }));

    await waitFor(() => {
      expect(within(queue).getAllByRole('link')).toHaveLength(QUEUE_PAGE_SIZE + 1);
    });
    expect(within(queue).queryByRole('button', { name: ro.queue.more })).not.toBeInTheDocument();
  });

  it('folds the queue below the desktop width and closes it after a listing is picked', async () => {
    stubMatchMedia(matchesQueries(BELOW_LG_QUERY));
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
    const [, secondListing] = SEEDED_REVIEW_LISTINGS;
    const { user } = await openModeration();
    const queue = screen.getByRole('navigation', { name: ro.queue.label });
    const trigger = within(queue).getByRole('button', { expanded: false });

    expect(within(queue).queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: ro.queue.hide })).not.toBeInTheDocument();

    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await user.click(
      within(queue).getByRole('link', { name: new RegExp(secondListing?.title ?? '') }),
    );

    expect(
      await screen.findByRole('heading', { level: 2, name: secondListing?.title }),
    ).toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });
});
