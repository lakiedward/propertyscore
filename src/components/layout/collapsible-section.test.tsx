import { screen } from '@testing-library/react';
import { CollapsibleContent } from '@/components/ui/collapsible';
import { renderWithProviders } from '@/test/render';
import { CollapsibleSection } from './collapsible-section';
import { CollapsibleSectionTrigger } from './collapsible-section-trigger';

type HarnessProps = {
  isCollapsible: boolean;
  isOpen?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (isOpen: boolean) => void;
};

function Harness({ isCollapsible, isOpen, defaultOpen, onOpenChange }: HarnessProps) {
  return (
    <CollapsibleSection
      isCollapsible={isCollapsible}
      isOpen={isOpen}
      defaultOpen={defaultOpen}
      onOpenChange={onOpenChange}
    >
      {isCollapsible ? <CollapsibleSectionTrigger>Versiuni</CollapsibleSectionTrigger> : null}
      <CollapsibleContent>
        <p>Lista versiunilor</p>
      </CollapsibleContent>
    </CollapsibleSection>
  );
}

describe('CollapsibleSection', () => {
  it('always shows its content when it cannot collapse', async () => {
    await renderWithProviders(<Harness isCollapsible={false} />);

    expect(screen.getByText('Lista versiunilor')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Versiuni' })).not.toBeInTheDocument();
  });

  it('starts closed and opens from its trigger when it can collapse', async () => {
    const onOpenChange = vi.fn();
    const { user } = await renderWithProviders(
      <Harness isCollapsible onOpenChange={onOpenChange} />,
    );

    const trigger = screen.getByRole('button', { name: 'Versiuni' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Lista versiunilor')).not.toBeInTheDocument();

    await user.click(trigger);

    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Lista versiunilor')).toBeInTheDocument();
    expect(onOpenChange).toHaveBeenCalledWith(true);
  });

  it('starts open with defaultOpen', async () => {
    await renderWithProviders(<Harness isCollapsible defaultOpen />);

    expect(screen.getByRole('button', { name: 'Versiuni' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('follows isOpen when the caller controls it', async () => {
    const onOpenChange = vi.fn();
    const { user } = await renderWithProviders(
      <Harness isCollapsible isOpen={false} onOpenChange={onOpenChange} />,
    );

    await user.click(screen.getByRole('button', { name: 'Versiuni' }));

    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(screen.queryByText('Lista versiunilor')).not.toBeInTheDocument();
  });
});
