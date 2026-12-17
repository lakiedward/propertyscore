import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { renderWithProviders } from '@/test/render';
import { GrowingTextInput } from './growing-text-input';

function Harness() {
  const [value, setValue] = useState('Pereți');
  return (
    <>
      <label htmlFor="text">Text</label>
      <GrowingTextInput
        id="text"
        name="text"
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
        }}
        onBlur={() => undefined}
      />
    </>
  );
}

function stubPhoneWidth(isPhone: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
    matches: isPhone && query === '(max-width: 767px)',
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }));
}

describe('GrowingTextInput', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('is a single-line input from the tablet width up', async () => {
    stubPhoneWidth(false);
    await renderWithProviders(<Harness />);

    expect(screen.getByLabelText('Text').tagName).toBe('INPUT');
  });

  it('grows as a text area on phones and keeps the text on one line', async () => {
    stubPhoneWidth(true);
    const user = userEvent.setup();
    await renderWithProviders(<Harness />);

    const field = screen.getByLabelText('Text');
    expect(field.tagName).toBe('TEXTAREA');

    await user.type(field, ' și{Enter}tavane');

    expect(field).toHaveValue('Pereți șitavane');
  });
});
