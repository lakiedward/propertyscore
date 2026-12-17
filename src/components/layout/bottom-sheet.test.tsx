import { screen } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import roCommon from '@/i18n/locales/ro/common.json';
import { renderWithProviders } from '@/test/render';
import { BottomSheet } from './bottom-sheet';

function renderSheet(onOpenChange = vi.fn()) {
  return renderWithProviders(
    <BottomSheet
      isOpen
      onOpenChange={onOpenChange}
      title="Programări de alocat"
      description="5 inspecții fără inspector"
    >
      <p>Conținutul foii</p>
    </BottomSheet>,
  );
}

async function dragDown(user: UserEvent, distance: number) {
  const target = screen.getByTestId('bottom-sheet-handle');
  await user.pointer([
    { keys: '[MouseLeft>]', target, coords: { clientX: 100, clientY: 100 } },
    { target, coords: { clientX: 100, clientY: 100 + distance } },
    { keys: '[/MouseLeft]', target, coords: { clientX: 100, clientY: 100 + distance } },
  ]);
}

describe('BottomSheet', () => {
  beforeEach(() => {
    HTMLElement.prototype.setPointerCapture = vi.fn();
  });

  it('shows its title, description and content', async () => {
    await renderSheet();

    const dialog = screen.getByRole('dialog', { name: 'Programări de alocat' });
    expect(dialog).toHaveAccessibleDescription('5 inspecții fără inspector');
    expect(screen.getByText('Conținutul foii')).toBeInTheDocument();
  });

  it('closes from its close button', async () => {
    const onOpenChange = vi.fn();
    const { user } = await renderSheet(onOpenChange);

    await user.click(screen.getByRole('button', { name: roCommon.actions.close }));

    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('closes when dragged down far enough', async () => {
    const onOpenChange = vi.fn();
    const { user } = await renderSheet(onOpenChange);

    await dragDown(user, 200);

    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('stays open after a short drag', async () => {
    const onOpenChange = vi.fn();
    const { user } = await renderSheet(onOpenChange);

    await dragDown(user, 12);

    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByTestId('bottom-sheet-panel')).toHaveStyle({
      transform: 'translateY(0px)',
    });
  });

  it('does not start a drag from its close button', async () => {
    const onOpenChange = vi.fn();
    const { user } = await renderSheet(onOpenChange);
    const closeButton = screen.getByRole('button', { name: roCommon.actions.close });

    await user.pointer([
      { keys: '[MouseLeft>]', target: closeButton, coords: { clientX: 100, clientY: 100 } },
      { target: closeButton, coords: { clientX: 100, clientY: 300 } },
    ]);

    expect(screen.getByTestId('bottom-sheet-panel')).toHaveStyle({
      transform: 'translateY(0px)',
    });
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('closes on Escape', async () => {
    const onOpenChange = vi.fn();
    const { user } = await renderSheet(onOpenChange);

    await user.keyboard('{Escape}');

    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
