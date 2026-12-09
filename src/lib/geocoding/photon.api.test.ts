import { delay, http, HttpResponse } from 'msw';
import { env } from '@/config/env';
import { AppError } from '@/lib/errors';
import { PARIS_STREET } from '@/test/msw/handlers/geocoding';
import { server } from '@/test/msw/server';
import { PHOTON_TIMEOUT_MS, reverseGeocode, searchAddresses } from './photon.api';

const PHOTON_URL = env.photonUrl;

describe('photon api', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    { name: 'search', path: '/api/', run: () => searchAddresses('Strada Paris') },
    { name: 'reverse', path: '/reverse', run: () => reverseGeocode(PARIS_STREET.position) },
  ])('gives up on a $name that does not answer in time', async ({ path, run }) => {
    server.use(
      http.get(`${PHOTON_URL}${path}`, async () => {
        await delay('infinite');
        return HttpResponse.json({ features: [] });
      }),
    );
    let settled = false;
    const request = run().finally(() => {
      settled = true;
    });
    const outcome = request.catch((error: unknown) => error);

    await vi.advanceTimersByTimeAsync(PHOTON_TIMEOUT_MS - 100);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(200);

    const error = await outcome;
    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({ code: 'network', message: 'Photon request timed out' });
  });

  it('stops when the caller cancels', async () => {
    server.use(
      http.get(`${PHOTON_URL}/api/`, async () => {
        await delay('infinite');
        return HttpResponse.json({ features: [] });
      }),
    );
    const controller = new AbortController();
    const outcome = searchAddresses('Strada Paris', controller.signal).catch(
      (error: unknown) => error,
    );

    controller.abort();

    expect(await outcome).toMatchObject({ code: 'network', message: 'Photon request failed' });
  });
});
