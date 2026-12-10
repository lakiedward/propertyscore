import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/render';
import { PricingComparison } from './pricing-comparison';

const VALUE_LABELS = { yes: 'Inclus', no: 'Nu este inclus', partial: 'Parțial' } as const;

describe('PricingComparison', () => {
  it('announces the value of every cell before its text', async () => {
    await renderWithProviders(
      <PricingComparison
        caption="Comparație servicii"
        featureHeader="Ce primești"
        columns={[
          { key: 'physical', label: 'Property Fizic', header: 'Property Fizic', tone: 'physical' },
          { key: 'online', label: 'Smart Check', header: 'Smart Check', tone: 'online' },
        ]}
        rows={[
          {
            key: 'visit',
            label: 'Vizită la fața locului',
            cells: [
              { value: 'yes', text: 'Inspector la locuință' },
              { value: 'no', text: 'Doar date online' },
            ],
          },
          {
            key: 'zone',
            label: 'Analiza zonei',
            cells: [
              { value: 'partial', text: 'Pe scurt' },
              { value: 'yes', text: 'Completă' },
            ],
          },
        ]}
        valueLabels={VALUE_LABELS}
      />,
    );

    const table = screen.getByRole('table', { name: 'Comparație servicii' });
    const visit = within(table).getByRole('row', { name: /Vizită la fața locului/ });
    expect(
      within(visit)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual([
      'Property Fizic, Inclus: Inspector la locuință',
      'Smart Check, Nu este inclus: Doar date online',
    ]);
    expect(within(visit).getByText('Property Fizic,')).toHaveClass('sr-only', 'w820:hidden');
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((header) => header.textContent),
    ).toEqual(['Ce primești', 'Property Fizic', 'Smart Check']);
    const zone = within(table).getByRole('row', { name: /Analiza zonei/ });
    expect(within(zone).getByText(`${VALUE_LABELS.partial}:`)).toHaveClass('sr-only');
  });

  it('shows a short header and a row note for the phone matrix', async () => {
    await renderWithProviders(
      <PricingComparison
        caption="Comparație servicii"
        featureHeader="Ce primești"
        columns={[
          {
            key: 'physical',
            label: 'Property Fizic',
            header: 'Property Fizic · 500 lei',
            shortHeader: 'PF',
            tone: 'physical',
          },
          {
            key: 'online',
            label: 'Smart Check',
            header: 'Smart Check · 30 lei',
            shortHeader: 'SC',
            tone: 'online',
          },
        ]}
        rows={[
          {
            key: 'listing',
            label: 'Anunț de vânzare',
            note: 'PF îl face, SC îl publici tu',
            cells: [
              { value: 'yes', text: 'Îl facem noi' },
              { value: 'partial', text: 'Îl publici tu' },
            ],
          },
        ]}
        valueLabels={VALUE_LABELS}
      />,
    );

    const table = screen.getByRole('table', { name: 'Comparație servicii' });
    expect(within(table).getByText('PF')).toHaveClass('w820:hidden');
    expect(within(table).getByText('Property Fizic · 500 lei')).toHaveClass('hidden', 'w820:block');
    const listing = within(table).getByRole('rowheader', { name: /Anunț de vânzare/ });
    expect(within(listing).getByText('PF îl face, SC îl publici tu')).toHaveClass('w820:hidden');
  });
});
