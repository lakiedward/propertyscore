import { screen } from '@testing-library/react';
import { renderWithProviders } from '@/test/render';
import { MapPin } from './map-pin';

const NAME = 'Apartament 2 camere, 450 €';

describe('MapPin', () => {
  it('is a pressed button named after the listing when selected', async () => {
    await renderWithProviders(
      <MapPin
        kind="online"
        label="450 €"
        accessibleName={NAME}
        isActive
        isSelected
        onSelect={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: NAME })).toHaveAttribute('aria-pressed', 'true');
  });

  it('calls onSelect when pressed', async () => {
    const onSelect = vi.fn();
    const { user } = await renderWithProviders(
      <MapPin
        kind="none"
        label="450 €"
        accessibleName={NAME}
        isActive={false}
        isSelected={false}
        onSelect={onSelect}
      />,
    );
    const pin = screen.getByRole('button', { name: NAME });
    expect(pin).toHaveAttribute('aria-pressed', 'false');

    await user.click(pin);

    expect(onSelect).toHaveBeenCalledOnce();
  });

  it('draws the brand pin forest with white text when it is not tied to a trust kind', async () => {
    await renderWithProviders(
      <MapPin
        kind="brand"
        label="97.000 €"
        accessibleName={NAME}
        isActive={false}
        isSelected={false}
        onSelect={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: NAME })).toHaveClass(
      'bg-primary',
      'text-primary-foreground',
    );
  });

  it('is only a picture when nothing can be selected', async () => {
    await renderWithProviders(
      <MapPin kind="brand" label="97.000 €" accessibleName={NAME} isActive isSelected={false} />,
    );

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByText('97.000 €')).toHaveAttribute('aria-hidden', 'true');
  });
});

it.each([
  [false, false, '186.000 €'],
  [true, false, '186.000 €, Property Fizic'],
  [false, true, '186.000 €, Smart Check'],
  [true, true, '186.000 €, Property Fizic, Smart Check'],
] as const)('names the public price pin (%s, %s)', async (hasPhysical, hasSmartCheck, name) => {
  await renderWithProviders(
    <MapPin
      label="186k €"
      accessibleName="186.000 €"
      kind="brand"
      shape="tag"
      isActive={false}
      isSelected
      hasPhysical={hasPhysical}
      hasSmartCheck={hasSmartCheck}
    />,
  );
  expect(screen.getByRole('img', { name })).toBeVisible();
});
