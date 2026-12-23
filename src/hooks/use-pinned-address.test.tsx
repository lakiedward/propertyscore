import { act, screen, waitFor } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import type { LngLat } from '@/components/map/map.config';
import { env } from '@/config/env';
import { PHOTON_TIMEOUT_MS } from '@/lib/geocoding/photon.api';
import {
  PARIS_STREET,
  photonFeature,
  photonReverseFailure,
  photonReverseResponse,
  VICTORIEI_STREET,
} from '@/test/msw/handlers/geocoding';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { usePinnedAddress } from './use-pinned-address';

const SLOW_PIN: LngLat = [21.2, 45.7];
const FAST_PIN: LngLat = [26.09, 44.43];

type HarnessProps = {
  onChange: (value: { address: string; pin: LngLat | null }) => void;
};

function Harness({ onChange }: HarnessProps) {
  const location = usePinnedAddress({ address: 'Strada Veche 1', pin: null, onChange });
  return (
    <div>
      <output aria-label="address">{location.address}</output>
      <output aria-label="state">{location.reverseState}</output>
      <output aria-label="matches">
        {location.search.matches.map((match) => match.label).join('|')}
      </output>
      <button type="button" onClick={() => void location.movePin(SLOW_PIN)}>
        slow
      </button>
      <button type="button" onClick={() => void location.movePin(FAST_PIN)}>
        fast
      </button>
      <button
        type="button"
        onClick={() => {
          location.setAddress('Strada Paris');
        }}
      >
        type
      </button>
      <button
        type="button"
        onClick={() => {
          location.chooseMatch({
            id: 'N1',
            main: 'Strada Paris 3',
            sub: 'Timișoara',
            label: 'Strada Paris 3, Timișoara',
            position: PARIS_STREET.position,
          });
        }}
      >
        choose
      </button>
    </div>
  );
}

function output(name: string) {
  return screen.getByRole('status', { name });
}

describe('usePinnedAddress', () => {
  it('looks up the address of a moved pin and reports both changes', async () => {
    const onChange = vi.fn();
    const { user } = await renderWithProviders(<Harness onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: 'fast' }));

    expect(onChange).toHaveBeenNthCalledWith(1, {
      address: '',
      pin: FAST_PIN,
      isResolving: true,
    });
    expect(await screen.findByText('Strada Paris 3, Timișoara')).toBeVisible();
    expect(output('state')).toHaveTextContent('idle');
    expect(onChange).toHaveBeenLastCalledWith({
      address: 'Strada Paris 3, Timișoara',
      pin: FAST_PIN,
      isResolving: false,
    });
  });

  it('drops the old address as soon as the pin moves', async () => {
    server.use(
      http.get(`${env.photonUrl}/reverse`, async () => {
        await delay('infinite');
        return HttpResponse.json({ features: [] });
      }),
    );
    const { user } = await renderWithProviders(<Harness onChange={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: 'fast' }));

    expect(output('state')).toHaveTextContent('resolving');
    expect(output('address')).toBeEmptyDOMElement();
  });

  it('clears the address when nothing is found at the pin', async () => {
    server.use(photonReverseResponse(null));
    const onChange = vi.fn();
    const { user } = await renderWithProviders(<Harness onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: 'fast' }));

    expect(await screen.findByText('notFound')).toBeVisible();
    expect(output('address')).toBeEmptyDOMElement();
    expect(onChange).toHaveBeenLastCalledWith({ address: '', pin: FAST_PIN, isResolving: false });
  });

  it('marks a failed lookup after a single request', async () => {
    const requests: string[] = [];
    const countRequest = ({ request }: { request: Request }) => {
      requests.push(request.url);
    };
    server.events.on('request:start', countRequest);
    server.use(photonReverseFailure());
    const onChange = vi.fn();
    const { user } = await renderWithProviders(<Harness onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: 'fast' }));

    expect(await screen.findByText('failed')).toBeVisible();
    server.events.removeListener('request:start', countRequest);
    expect(onChange).toHaveBeenLastCalledWith({ address: '', pin: FAST_PIN, isResolving: false });
    expect(requests.filter((url) => url.includes('/reverse'))).toHaveLength(1);
  });

  it('stops looking up a pin that gets no answer and keeps the pin for a typed address', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let requests = 0;
      server.use(
        http.get(`${env.photonUrl}/reverse`, async () => {
          requests += 1;
          await delay('infinite');
          return HttpResponse.json({ features: [] });
        }),
      );
      const onChange = vi.fn();
      const { user } = await renderWithProviders(<Harness onChange={onChange} />);

      await user.click(screen.getByRole('button', { name: 'fast' }));
      expect(output('state')).toHaveTextContent('resolving');
      await waitFor(() => {
        expect(requests).toBe(1);
      });
      await act(() => vi.advanceTimersByTimeAsync(PHOTON_TIMEOUT_MS));
      await waitFor(() => {
        expect(requests).toBe(2);
      });
      expect(output('state')).toHaveTextContent('resolving');
      await act(() => vi.advanceTimersByTimeAsync(PHOTON_TIMEOUT_MS));

      expect(await screen.findByText('failed')).toBeVisible();
      expect(onChange).toHaveBeenLastCalledWith({ address: '', pin: FAST_PIN, isResolving: false });

      await user.click(screen.getByRole('button', { name: 'type' }));

      expect(output('state')).toHaveTextContent('idle');
      expect(onChange).toHaveBeenLastCalledWith({
        address: 'Strada Paris',
        pin: FAST_PIN,
        isResolving: false,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('finds the address on the second try after the service was asleep', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let requests = 0;
      server.use(
        http.get(`${env.photonUrl}/reverse`, async () => {
          requests += 1;
          if (requests === 1) {
            await delay('infinite');
          }
          return HttpResponse.json({ features: [photonFeature(PARIS_STREET)] });
        }),
      );
      const { user } = await renderWithProviders(<Harness onChange={vi.fn()} />);

      await user.click(screen.getByRole('button', { name: 'fast' }));
      await waitFor(() => {
        expect(requests).toBe(1);
      });
      await act(() => vi.advanceTimersByTimeAsync(PHOTON_TIMEOUT_MS));

      expect(await screen.findByText('Strada Paris 3, Timișoara')).toBeVisible();
      expect(output('state')).toHaveTextContent('idle');
    } finally {
      vi.useRealTimers();
    }
  });

  it('wakes the address service before the visitor types', async () => {
    let requests = 0;
    server.use(
      http.get(`${env.photonUrl}/api/`, () => {
        requests += 1;
        return HttpResponse.json({ features: [] });
      }),
    );

    await renderWithProviders(<Harness onChange={vi.fn()} />);

    await waitFor(() => {
      expect(requests).toBe(1);
    });
    expect(output('address')).toHaveTextContent('Strada Veche 1');
    expect(output('matches')).toBeEmptyDOMElement();
  });

  it('keeps the address of the last pin when an earlier lookup answers late', async () => {
    let releaseSlow: () => void = () => undefined;
    const slowGate = new Promise<void>((resolve) => {
      releaseSlow = resolve;
    });
    let hasSlowAnswered = false;
    server.use(
      http.get(`${env.photonUrl}/reverse`, async ({ request }) => {
        const isSlow = new URL(request.url).searchParams.get('lat') === String(SLOW_PIN[1]);
        if (isSlow) {
          await slowGate;
          hasSlowAnswered = true;
        }
        return HttpResponse.json({
          features: [photonFeature(isSlow ? PARIS_STREET : VICTORIEI_STREET)],
        });
      }),
    );
    const onChange = vi.fn();
    const { user } = await renderWithProviders(<Harness onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: 'slow' }));
    await user.click(screen.getByRole('button', { name: 'fast' }));

    expect(await screen.findByText('Calea Victoriei 12, București')).toBeVisible();
    releaseSlow();
    await waitFor(() => {
      expect(hasSlowAnswered).toBe(true);
    });
    expect(output('address')).toHaveTextContent('Calea Victoriei 12, București');
    expect(onChange).not.toHaveBeenCalledWith(
      expect.objectContaining({ address: 'Strada Paris 3, Timișoara' }),
    );
  });

  it('places the pin of a chosen match', async () => {
    const onChange = vi.fn();
    const { user } = await renderWithProviders(<Harness onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: 'choose' }));

    expect(output('address')).toHaveTextContent('Strada Paris 3, Timișoara');
    expect(onChange).toHaveBeenCalledWith({
      address: 'Strada Paris 3, Timișoara',
      pin: PARIS_STREET.position,
      isResolving: false,
    });
  });

  it('searches the typed address', async () => {
    const onChange = vi.fn();
    const { user } = await renderWithProviders(<Harness onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: 'type' }));

    expect(onChange).toHaveBeenCalledWith({
      address: 'Strada Paris',
      pin: null,
      isResolving: false,
    });
    expect(await screen.findByText('Strada Paris 3, Timișoara')).toBeVisible();
    expect(output('matches')).toHaveTextContent('Strada Paris 3, Timișoara');
  });
});
