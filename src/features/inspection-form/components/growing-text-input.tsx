import type { ChangeEvent, KeyboardEvent } from 'react';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { BELOW_MD_QUERY, useMediaQuery } from '@/hooks/use-media-query';

type GrowingTextInputProps = {
  id: string;
  name: string;
  value: string;
  onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  onBlur: () => void;
  ref?: (element: HTMLInputElement | HTMLTextAreaElement | null) => void;
  placeholder?: string;
  lang?: string;
  disabled?: boolean;
  'aria-invalid'?: boolean;
};

function keepOnOneLine(event: KeyboardEvent<HTMLTextAreaElement>) {
  if (event.key === 'Enter') {
    event.preventDefault();
  }
}

export function GrowingTextInput(props: GrowingTextInputProps) {
  const isPhone = useMediaQuery(BELOW_MD_QUERY);

  if (!isPhone) {
    return <Input {...props} />;
  }

  return (
    <Textarea
      {...props}
      rows={1}
      enterKeyHint="done"
      onKeyDown={keepOnOneLine}
      className="min-h-control resize-none py-2.5"
    />
  );
}
