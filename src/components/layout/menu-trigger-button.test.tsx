import { screen } from '@testing-library/react';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import roCommon from '@/i18n/locales/ro/common.json';
import { renderWithProviders } from '@/test/render';
import { MenuTriggerButton } from './menu-trigger-button';

describe('MenuTriggerButton', () => {
  it('is named for the menu it opens', async () => {
    await renderWithProviders(<MenuTriggerButton />);

    expect(screen.getByRole('button', { name: roCommon.site.header.openMenu })).toBeInTheDocument();
  });

  it('opens a drawer when it is the trigger of a Sheet', async () => {
    const { user } = await renderWithProviders(
      <Sheet>
        <SheetTrigger asChild>
          <MenuTriggerButton tone="inverse" />
        </SheetTrigger>
        <SheetContent>
          <SheetTitle>Meniu</SheetTitle>
          <SheetDescription>Navigare</SheetDescription>
        </SheetContent>
      </Sheet>,
    );

    await user.click(screen.getByRole('button', { name: roCommon.site.header.openMenu }));

    expect(screen.getByRole('dialog', { name: 'Meniu' })).toBeInTheDocument();
  });
});
