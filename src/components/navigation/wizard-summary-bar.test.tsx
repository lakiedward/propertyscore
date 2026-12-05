import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MapPinIcon } from 'lucide-react';
import { useState } from 'react';
import { renderWithProviders } from '@/test/render';
import { WizardSummaryBar, type WizardNextAction } from './wizard-summary-bar';

const baseProps = {
  label: 'Sumar',
  listLabel: 'Rezumat',
  backLabel: 'Înapoi',
};

type SwitchingHarnessProps = {
  onSubmit: () => void;
};

function SwitchingHarness({ onSubmit }: SwitchingHarnessProps) {
  const [next, setNext] = useState<WizardNextAction>({
    kind: 'click',
    label: 'Continuă',
    onClick: () => {
      setNext({ kind: 'submit', formId: 'next-step', label: 'Continuă' });
    },
    isDisabled: false,
    blockedHint: 'Alege',
  });
  return (
    <>
      <form
        id="next-step"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      />
      <WizardSummaryBar {...baseProps} items={null} nextHint={null} next={next} onBack={null} />
    </>
  );
}

describe('WizardSummaryBar', () => {
  it('lists the choices and runs back and continue', async () => {
    const user = userEvent.setup();
    const onBack = vi.fn();
    const onNext = vi.fn();
    await renderWithProviders(
      <WizardSummaryBar
        {...baseProps}
        items={[
          {
            key: 'address',
            icon: MapPinIcon,
            label: 'Adresă',
            value: 'Strada Mare 1',
            isDone: true,
          },
        ]}
        nextHint={null}
        next={{
          kind: 'click',
          label: 'Continuă',
          onClick: onNext,
          isDisabled: false,
          blockedHint: 'Alege',
        }}
        onBack={onBack}
      />,
    );

    const bar = within(screen.getByRole('region', { name: 'Sumar' }));
    expect(bar.getByRole('list', { name: 'Rezumat' })).toBeInTheDocument();
    expect(bar.getByText('Strada Mare 1')).toBeVisible();
    await user.click(bar.getByRole('button', { name: 'Înapoi' }));
    await user.click(bar.getByRole('button', { name: 'Continuă' }));
    expect(onBack).toHaveBeenCalledOnce();
    expect(onNext).toHaveBeenCalledOnce();
  });

  it('shows why continuing is blocked and the next step hint', async () => {
    await renderWithProviders(
      <WizardSummaryBar
        {...baseProps}
        items={null}
        nextHint="Următorul: Confirmare"
        next={{
          kind: 'click',
          label: 'Continuă',
          onClick: vi.fn(),
          isDisabled: true,
          blockedHint: 'Alege o opțiune',
        }}
        onBack={null}
      />,
    );

    expect(screen.getByRole('button', { name: 'Continuă' })).toBeDisabled();
    expect(screen.getByText('Alege o opțiune')).toBeVisible();
    expect(screen.getByText('Următorul: Confirmare')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Înapoi' })).not.toBeInTheDocument();
  });

  it('submits the form it names', async () => {
    await renderWithProviders(
      <WizardSummaryBar
        {...baseProps}
        items={null}
        nextHint={null}
        next={{ kind: 'submit', formId: 'step-form', label: 'Continuă' }}
        onBack={null}
      />,
    );

    const button = screen.getByRole('button', { name: 'Continuă' });
    expect(button).toHaveAttribute('type', 'submit');
    expect(button).toHaveAttribute('form', 'step-form');
  });

  it('does not submit the next step with the click that opened it', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    await renderWithProviders(<SwitchingHarness onSubmit={onSubmit} />);

    await user.click(screen.getByRole('button', { name: 'Continuă' }));

    expect(screen.getByRole('button', { name: 'Continuă' })).toHaveAttribute('type', 'submit');
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
