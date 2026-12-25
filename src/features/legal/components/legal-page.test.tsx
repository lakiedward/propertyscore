import { screen, within } from '@testing-library/react';
import en from '@/i18n/locales/en/legal.json';
import ro from '@/i18n/locales/ro/legal.json';
import { renderAppRoute } from '@/test/render';
import { LEGAL_SECTIONS } from '../legal.config';

const TEXTS = { ro, en };

describe('LegalPage', { timeout: 20_000 }, () => {
  it.each([
    ['ro', 'terms'],
    ['ro', 'privacy'],
    ['en', 'terms'],
    ['en', 'privacy'],
  ] as const)(
    'shows every section in %s on /%s, without markup left in the text',
    async (locale, document) => {
      const { container } = await renderAppRoute(`/${document}`, { locale });
      const { title, sections } = TEXTS[locale][document];

      expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument();
      expect(LEGAL_SECTIONS[document]).toHaveLength(Object.keys(sections).length);
      for (const section of Object.values<{ title: string }>(sections)) {
        expect(screen.getByRole('heading', { level: 2, name: section.title })).toBeInTheDocument();
      }
      expect(container).not.toHaveTextContent(/<\/?\w+>|\*\*|\]\(/u);
    },
  );

  it('links the terms to the policy and to ANPC', async () => {
    await renderAppRoute('/terms');

    const about = await screen.findByRole('region', { name: ro.terms.sections.about.title });
    expect(within(about).getByRole('link')).toHaveAttribute('href', '/privacy');
    const complaints = screen.getByRole('region', { name: ro.terms.sections.complaints.title });
    const anpc = within(complaints).getByRole('link');
    expect(anpc).toHaveAttribute('href', 'https://reclamatiisal.anpc.ro');
    expect(anpc).toHaveAttribute('target', '_blank');
  });

  it('lists what the browser keeps in a table under the cookies anchor', async () => {
    await renderAppRoute('/privacy');

    const cookies = await screen.findByRole('region', { name: ro.privacy.sections.cookies.title });
    expect(cookies).toHaveAttribute('id', 'cookies');
    expect(within(cookies).getAllByRole('row')).toHaveLength(11);
    expect(within(cookies).getByText('locale')).toBeInTheDocument();
  });

  it('opens the contents and points to a section', async () => {
    const { user } = await renderAppRoute('/privacy');
    await user.click(await screen.findByRole('button', { name: ro.contents }));

    const [contents] = screen.getAllByRole('navigation', { name: ro.contents });
    if (!contents) throw new Error('The contents are missing');
    expect(
      within(contents).getByRole('link', { name: ro.privacy.sections.cookies.title }),
    ).toHaveAttribute('href', '/privacy#cookies');
  });
});
