import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { BELOW_MD_QUERY } from '@/hooks/use-media-query';
import { matchesQueries, stubMatchMedia } from '@/test/mocks/match-media';
import { renderWithProviders } from '@/test/render';
import { GrowingTextInput } from './growing-text-input';

type HarnessProps = {
  onBlur?: () => void;
};

function Harness({ onBlur = () => undefined }: HarnessProps) {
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
        onBlur={onBlur}
      />
    </>
  );
}

describe('GrowingTextInput', () => {
  it('is a single-line input from the tablet width up', async () => {
    stubMatchMedia(false);
    await renderWithProviders(<Harness />);

    expect(screen.getByLabelText('Text').tagName).toBe('INPUT');
  });

  it('grows as a text area on phones and keeps the text on one line', async () => {
    stubMatchMedia(matchesQueries(BELOW_MD_QUERY));
    const user = userEvent.setup();
    await renderWithProviders(<Harness />);

    const field = screen.getByLabelText('Text');
    expect(field.tagName).toBe('TEXTAREA');

    await user.type(field, ' și{Enter}tavane');

    expect(field).toHaveValue('Pereți șitavane');
  });

  it('turns pasted line breaks into spaces on phones', async () => {
    stubMatchMedia(matchesQueries(BELOW_MD_QUERY));
    const user = userEvent.setup();
    await renderWithProviders(<Harness />);

    const field = screen.getByLabelText('Text');
    await user.clear(field);
    await user.click(field);
    await user.paste('Pereți\nși tavane');

    expect(field).toHaveValue('Pereți și tavane');
  });

  it.each([
    { from: 'phone', to: 'tablet', startsOnPhone: true },
    { from: 'tablet', to: 'phone', startsOnPhone: false },
  ])(
    'keeps the focused field while the width goes from $from to $to',
    async ({ startsOnPhone }) => {
      const phone = matchesQueries(BELOW_MD_QUERY);
      const media = stubMatchMedia(startsOnPhone ? phone : false);
      const handleBlur = vi.fn();
      const user = userEvent.setup();
      await renderWithProviders(<Harness onBlur={handleBlur} />);

      const field = screen.getByLabelText('Text');
      await user.type(field, ' și');
      act(() => {
        media.change(startsOnPhone ? false : phone);
      });

      expect(screen.getByLabelText('Text')).toBe(field);
      expect(field).toHaveFocus();
      await user.keyboard(' tavane');
      expect(field).toHaveValue('Pereți și tavane');
      expect(handleBlur).not.toHaveBeenCalled();

      await user.tab();

      expect(handleBlur).toHaveBeenCalledTimes(1);
      expect(screen.getByLabelText('Text')).toBe(field);
      expect(field).toHaveValue('Pereți și tavane');
    },
  );

  it('follows the width while it is not focused', async () => {
    const phone = matchesQueries(BELOW_MD_QUERY);
    const media = stubMatchMedia(phone);
    await renderWithProviders(<Harness />);

    act(() => {
      media.change(false);
    });
    expect(screen.getByLabelText('Text').tagName).toBe('INPUT');

    act(() => {
      media.change(phone);
    });
    expect(screen.getByLabelText('Text').tagName).toBe('TEXTAREA');
  });
});
