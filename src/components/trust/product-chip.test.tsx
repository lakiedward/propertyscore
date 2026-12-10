import { screen } from '@testing-library/react';
import { renderWithProviders } from '@/test/render';
import { ProductChip } from './product-chip';

describe('ProductChip', () => {
  it('shows the value beside the product logo', async () => {
    await renderWithProviders(<ProductChip product="smartcheck" value="82" />);

    expect(screen.getByText('82')).toBeInTheDocument();
  });

  it('reads the label instead of the value when one is given', async () => {
    await renderWithProviders(
      <ProductChip product="physical" value="14 oct. 2026" label="Verificat · 14 oct. 2026" />,
    );

    expect(screen.getByText('Verificat · 14 oct. 2026')).toHaveClass('sr-only');
    expect(screen.getByText('14 oct. 2026')).toHaveAttribute('aria-hidden', 'true');
  });
});
