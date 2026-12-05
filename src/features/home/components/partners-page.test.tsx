import { screen, within } from '@testing-library/react';
import roHome from '@/i18n/locales/ro/home.json';
import { renderAppRoute } from '@/test/render';

const copy = roHome.partners;

describe('PartnersPage', () => {
  it('describes the affiliate programme without any amount', async () => {
    await renderAppRoute('/partners');

    expect(
      await screen.findByRole('heading', { level: 1, name: new RegExp(copy.titleLead) }),
    ).toBeInTheDocument();
    const main = within(screen.getByRole('main'));
    expect(main.getByText(copy.soon.title)).toBeVisible();
    expect(main.getByRole('link', { name: new RegExp(copy.cta) })).toHaveAttribute(
      'href',
      '/sign-up',
    );
    expect(main.queryByRole('link', { name: new RegExp(copy.programLink) })).toBeNull();
    expect(main.queryByText(/\d+\s*lei|RON/)).toBeNull();
  });
});
