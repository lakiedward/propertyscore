import { http, HttpResponse } from 'msw';
import { PARIS_STREET, photonFeature } from '@/test/msw/handlers/geocoding';
import { server } from '@/test/msw/server';

describe('Photon endpoint', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('uses the build URL for address search and reverse lookup', async () => {
    const url = 'https://photon.example.test';
    vi.stubEnv('VITE_PHOTON_URL', `${url}/`);
    vi.resetModules();
    const { reverseGeocode, searchAddresses } = await import('./photon.api');

    const response = () => HttpResponse.json({ features: [photonFeature(PARIS_STREET)] });
    server.use(http.get(`${url}/api/`, response), http.get(`${url}/reverse`, response));

    const address = 'Strada Paris 3, Timișoara';
    expect(await searchAddresses(address)).toMatchObject([{ label: address }]);
    expect(await reverseGeocode(PARIS_STREET.position)).toMatchObject({ label: address });
  });
});
