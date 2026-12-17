import { screen, waitFor, within } from '@testing-library/react';
import roCommon from '@/i18n/locales/ro/common.json';
import { SIDEBAR_COLLAPSED_STORAGE_KEY, TABLET_SIDEBAR_EXPANDED_STORAGE_KEY } from './panel-paths';
import { TABLET_QUERY } from '@/hooks/use-media-query';
import { signedInAs, signedOut } from '@/test/factories/auth';
import { matchesQueries, stubMatchMedia } from '@/test/mocks/match-media';
import { renderAppRoute } from '@/test/render';

const NAV = roCommon.panel.admin;

type User = Awaited<ReturnType<typeof renderAppRoute>>['user'];

async function* openMenus(user: User) {
  const [sidebar] = await screen.findAllByRole('navigation', { name: NAV.navLabel });
  if (!sidebar) {
    throw new Error('The admin sidebar is missing');
  }
  yield sidebar;
  await user.click(screen.getByRole('button', { name: roCommon.site.header.openMenu }));
  yield await screen.findByRole('dialog', { name: NAV.navLabel });
}

describe('AdminShell', { timeout: 20_000 }, () => {
  it('shows the admin sections to an admin', async () => {
    await renderAppRoute('/admin/users', { auth: signedInAs('admin') });

    const [sidebar] = await screen.findAllByRole('navigation', { name: NAV.navLabel });
    if (!sidebar) {
      throw new Error('The admin sidebar is missing');
    }
    expect(within(sidebar).getByText(NAV.groups.business)).toBeInTheDocument();
    expect(within(sidebar).getByRole('link', { name: NAV.nav.users })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(sidebar).getAllByRole('link')).toHaveLength(14);
    expect(screen.getAllByText(roCommon.panel.userMenu.role.admin).length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: roCommon.panel.backToSite })).toHaveAttribute(
      'href',
      '/',
    );
  });

  it('shows how many listings wait for review next to Anunțuri', async () => {
    await renderAppRoute('/admin', { auth: signedInAs('admin') });

    const [sidebar] = await screen.findAllByRole('navigation', { name: NAV.navLabel });
    if (!sidebar) {
      throw new Error('The admin sidebar is missing');
    }
    const pendingLabel = NAV.pendingListings_few.replace('{{count}}', '2');
    expect(
      await within(sidebar).findByRole(
        'link',
        { name: new RegExp(`^${NAV.nav.listings}\\s*${pendingLabel}$`) },
        { timeout: 5_000 },
      ),
    ).toBeInTheDocument();
  });

  it('shows the pending count in the phone drawer too', async () => {
    const { user } = await renderAppRoute('/admin', { auth: signedInAs('admin') });

    await user.click(await screen.findByRole('button', { name: roCommon.site.header.openMenu }));
    const drawer = await screen.findByRole('dialog', { name: NAV.navLabel });
    const pendingLabel = NAV.pendingListings_few.replace('{{count}}', '2');
    expect(
      await within(drawer).findByRole(
        'link',
        { name: new RegExp(`^${NAV.nav.listings}\\s*${pendingLabel}$`) },
        { timeout: 5_000 },
      ),
    ).toBeInTheDocument();
  });

  it('shows the Smart Check attention count in the sidebar and the phone drawer', async () => {
    const { user } = await renderAppRoute('/admin', { auth: signedInAs('admin') });

    const attentionLabel = NAV.smartCheckAttention_few.replace('{{count}}', '2');
    const linkName = new RegExp(`^${NAV.nav.smartCheck}\\s*${attentionLabel}$`, 'u');
    for await (const menu of openMenus(user)) {
      const link = await within(menu).findByRole('link', { name: linkName });
      expect(within(link).getByText('2')).toHaveAttribute('aria-hidden', 'true');
    }
  });

  it('lists Smart Check right after Property Fizic and marks only it as the open page', async () => {
    const { user } = await renderAppRoute('/admin/smart-check', { auth: signedInAs('admin') });

    for await (const menu of openMenus(user)) {
      const hrefs = within(menu)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href'));
      expect(hrefs.indexOf('/admin/smart-check')).toBe(hrefs.indexOf('/admin/content') + 1);
      const current = within(menu)
        .getAllByRole('link')
        .filter((link) => link.getAttribute('aria-current') === 'page');
      expect(current.map((link) => link.getAttribute('href'))).toEqual(['/admin/smart-check']);
    }
  });

  it('opens the settings inside the admin panel', async () => {
    await renderAppRoute('/admin/settings', { auth: signedInAs('admin') });

    const [sidebar] = await screen.findAllByRole('navigation', { name: NAV.navLabel });
    if (!sidebar) {
      throw new Error('The admin sidebar is missing');
    }
    expect(await within(sidebar).findByRole('link', { name: NAV.nav.settings })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: NAV.nav.settings }),
    ).toBeInTheDocument();
  });

  it('keeps an admin out of the user panel', async () => {
    const { router } = await renderAppRoute('/account/listings', { auth: signedInAs('admin') });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/admin');
    });
  });

  it('sends an admin from the user settings to the admin settings', async () => {
    const { router } = await renderAppRoute('/account/settings', { auth: signedInAs('admin') });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/admin/settings');
    });
  });

  it('sends a regular user from the admin panel to their own panel', async () => {
    const { router } = await renderAppRoute('/admin', { auth: signedInAs() });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/account');
    });
    expect(screen.queryByRole('navigation', { name: NAV.navLabel })).not.toBeInTheDocument();
  });

  it('sends an inspector from the user settings to the inspector settings', async () => {
    const { router } = await renderAppRoute('/account/settings', {
      auth: signedInAs('inspector'),
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/field/settings');
    });
  });

  it('starts with the sidebar collapsed on tablets and keeps its own tablet state', async () => {
    stubMatchMedia(matchesQueries(TABLET_QUERY));
    const { user } = await renderAppRoute('/admin', { auth: signedInAs('admin') });

    const expand = await screen.findByRole('button', { name: roCommon.panel.expandMenu });
    await user.click(expand);

    expect(
      await screen.findByRole('button', { name: roCommon.panel.collapseMenu }),
    ).toBeInTheDocument();
    expect(localStorage.getItem(TABLET_SIDEBAR_EXPANDED_STORAGE_KEY)).toBe('1');
    expect(localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY)).toBeNull();
  });

  it('sends a signed-out visitor to sign in first', async () => {
    const { router } = await renderAppRoute('/admin/payments', { auth: signedOut });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
    expect(router.state.location.search).toEqual({ redirect: '/admin/payments' });
  });
});
