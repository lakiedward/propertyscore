import { screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { formatList } from '@/i18n/format';
import en from '@/i18n/locales/en/smartCheck.json';
import roCommon from '@/i18n/locales/ro/common.json';
import ro from '@/i18n/locales/ro/smartCheck.json';
import { signedInAs, TEST_USER_ID } from '@/test/factories/auth';
import { buildProfile } from '@/test/factories/profile';
import { buildCheckOrder } from '@/test/factories/smart-check-report';
import { mapCanvasStubControl, STUB_PICK_LABEL } from '@/test/mocks/map-canvas-control';
import { postgrestErrorResponse } from '@/test/msw/postgrest-error';
import { server } from '@/test/msw/server';
import { supabaseUrl } from '@/test/msw/supabase-url';
import { renderAppRoute } from '@/test/render';
import { COVERED_CITIES } from '@/lib/geocoding/address-match';

vi.mock('@/components/map/map-canvas', () => import('@/test/mocks/map-canvas'));

const coverageUrl = supabaseUrl('/rest/v1/rpc/check_online_coverage');
const { address, latitude: lat, longitude: lng } = buildCheckOrder();
const COPY = { ro: ro.check, en: en.check } as const;

function cities() {
  return formatList(COVERED_CITIES.map((city) => city.name));
}
const MOVED_PIN: [number, number] = [21.2, 45.76];

function stepEyebrow(copy: { stepOf: string }, stepNumber: number) {
  return copy.stepOf.replace('{{step}}', String(stepNumber)).replace('{{total}}', '5');
}

function refused(reason: string) {
  return HttpResponse.json({ covered: false, city_slug: null, reason });
}

function heldAnswer(answer: () => Response) {
  const gate: { open?: () => void } = {};
  const held = new Promise<null>((resolve) => {
    gate.open = () => {
      resolve(null);
    };
  });
  server.use(
    http.post(coverageUrl, async () => {
      await held;
      return answer();
    }),
  );
  return () => {
    gate.open?.();
  };
}

const COVERED = () => HttpResponse.json({ covered: true, city_slug: 'timisoara', reason: null });
const ANSWERS = [
  ['covered', COVERED],
  ['unreachable', () => HttpResponse.error()],
] as const;

function renderStep(path: string, locale: 'ro' | 'en' = 'ro', options = {}) {
  server.use(
    http.get(supabaseUrl('/rest/v1/profiles'), () => HttpResponse.json(buildProfile({ locale }))),
  );
  return renderAppRoute(path, { locale, ...options });
}

async function continueFromSearch(locale: 'ro' | 'en' = 'ro') {
  const copy = locale === 'ro' ? ro.check : en.check;
  const { user } = await renderStep('/check', locale);
  await user.type(
    await screen.findByRole('combobox', { name: copy.address.label }),
    'Strada Paris',
  );
  await user.click(await screen.findByRole('option', { name: /Strada Paris 3/ }));
  await user.click(screen.getByRole('button', { name: copy.bar.continueTo.confirm }));
  return user;
}

describe('Smart Check coverage', () => {
  afterEach(() => {
    mapCanvasStubControl.pickPosition = [21.22571, 45.75372];
  });

  it.each([
    ['ro', 'outside_coverage'],
    ['en', 'outside_coverage'],
    ['ro', 'no_ready_snapshot'],
    ['ro', 'location_invalid'],
  ] as const)('keeps step 1 open in %s when the server answers %s', async (locale, reason) => {
    const copy = COPY[locale];
    const message = copy.coverage[reason];
    const requests: unknown[] = [];
    server.use(
      http.post(coverageUrl, async ({ request }) => {
        requests.push(await request.json());
        return refused(reason);
      }),
    );

    await continueFromSearch(locale);

    expect(await screen.findByText(message.replace('{{cities}}', cities()))).toBeVisible();
    expect(screen.getByText(stepEyebrow(copy, 1))).toBeVisible();
    expect(requests).toEqual([{ p_lat: 45.75372, p_lng: 21.22571 }]);
  });

  it.each([
    ['covered', () => HttpResponse.json({ covered: true, city_slug: 'timisoara', reason: null })],
    ['unreachable', () => HttpResponse.error()],
    ['failing', () => postgrestErrorResponse('XX000', 'boom', 500)],
  ])('moves on from step 1 when the server check is %s', async (_, response) => {
    server.use(http.post(coverageUrl, response));

    await continueFromSearch();

    expect(await screen.findByText(stepEyebrow(ro.check, 2))).toBeVisible();
    expect(
      screen.queryByText(ro.check.coverage.outside_coverage.replace('{{cities}}', cities())),
    ).not.toBeInTheDocument();
  });

  it('keeps step 2 open when the moved pin is refused by the server', async () => {
    server.use(
      http.post(coverageUrl, async ({ request }) => {
        const body = (await request.json()) as { p_lng: number };
        return body.p_lng === MOVED_PIN[0]
          ? refused('outside_coverage')
          : HttpResponse.json({ covered: true, city_slug: 'timisoara', reason: null });
      }),
    );
    mapCanvasStubControl.pickPosition = MOVED_PIN;
    const { user } = await renderStep(
      `/check?step=confirm&address=${encodeURIComponent(address)}&lat=${String(lat)}&lng=${String(lng)}`,
    );

    await user.click(await screen.findByRole('button', { name: ro.check.confirm.move }));
    await user.click(screen.getByRole('button', { name: STUB_PICK_LABEL }));
    await user.click(screen.getByRole('button', { name: ro.check.bar.continueTo.details }));

    expect(
      await screen.findByText(ro.check.coverage.outside_coverage.replace('{{cities}}', cities())),
    ).toBeVisible();
    expect(screen.getByText(stepEyebrow(ro.check, 2))).toBeVisible();
  });

  it.each(ANSWERS)(
    'stays on step 1 when the address changes while a %s answer is pending',
    async (_, answer) => {
      const release = heldAnswer(answer);

      const user = await continueFromSearch();
      await user.type(screen.getByRole('combobox', { name: ro.check.address.label }), ' bis');
      release();

      const form = screen.getByRole('form', { name: ro.check.address.label });
      await waitFor(() => {
        expect(form).toHaveAttribute('aria-busy', 'false');
      });
      expect(screen.getByText(stepEyebrow(ro.check, 1))).toBeVisible();
    },
  );

  it.each(ANSWERS)(
    'stays on step 2 when the pin moves while a %s answer is pending',
    async (_, answer) => {
      const release = heldAnswer(answer);
      mapCanvasStubControl.pickPosition = MOVED_PIN;
      const { user } = await renderStep(
        `/check?step=confirm&address=${encodeURIComponent(address)}&lat=${String(lat)}&lng=${String(lng)}`,
      );

      await user.click(await screen.findByRole('button', { name: ro.check.confirm.move }));
      await user.click(screen.getByRole('button', { name: ro.check.bar.continueTo.details }));
      await user.click(screen.getByRole('button', { name: STUB_PICK_LABEL }));
      release();

      const form = screen.getByRole('form', { name: ro.check.confirm.question });
      await waitFor(() => {
        expect(form).toHaveAttribute('aria-busy', 'false');
      });
      expect(screen.getByText(stepEyebrow(ro.check, 2))).toBeVisible();
    },
  );

  it('explains a refused payment with the Smart Check message and offers to change the address', async () => {
    server.use(
      http.get(supabaseUrl('/rest/v1/smartcheck_unlimited_accounts'), () =>
        HttpResponse.json([{ user_id: TEST_USER_ID }]),
      ),
      http.post(supabaseUrl('/rest/v1/rpc/create_online_report'), () =>
        postgrestErrorResponse('P0001', 'outside_coverage', 400),
      ),
    );
    const { user } = await renderStep(
      `/check?step=payment&address=${encodeURIComponent(address)}&lat=${String(lat)}&lng=${String(lng)}`,
      'ro',
      { auth: signedInAs('user') },
    );

    await user.click(await screen.findByRole('button', { name: ro.check.payment.generate }));

    expect(
      await screen.findByText(ro.check.coverage.outside_coverage.replace('{{cities}}', cities())),
    ).toBeVisible();
    expect(
      screen.queryByText(roCommon.errors.reasons.smartCheckOutsideCoverage),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: ro.check.payment.changeAddress })).toBeVisible();
  });
});
