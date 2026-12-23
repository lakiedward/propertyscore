import { useState, type ChangeEvent, type KeyboardEvent } from 'react';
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
  if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
    event.preventDefault();
  }
}

export function GrowingTextInput(props: GrowingTextInputProps) {
  const isPhone = useMediaQuery(BELOW_MD_QUERY);
  const [wasPhone, setWasPhone] = useState(isPhone);
  const [isGrowing, setIsGrowing] = useState(isPhone);
  const [isFocused, setIsFocused] = useState(false);

  if (wasPhone !== isPhone) {
    setWasPhone(isPhone);
    if (!isFocused) {
      setIsGrowing(isPhone);
    }
  }

  const handleFocus = () => {
    setIsFocused(true);
  };

  const handleBlur = () => {
    setIsFocused(false);
    props.onBlur();
  };

  if (!isGrowing) {
    return <Input {...props} onFocus={handleFocus} onBlur={handleBlur} />;
  }

  const handleChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    if (/[\r\n]/.test(event.target.value)) {
      event.target.value = event.target.value.replace(/[\r\n]+/g, ' ');
    }
    props.onChange(event);
  };

  return (
    <Textarea
      {...props}
      onChange={handleChange}
      onFocus={handleFocus}
      onBlur={handleBlur}
      rows={1}
      enterKeyHint="done"
      onKeyDown={keepOnOneLine}
      className="min-h-control resize-none py-2.5"
    />
  );
}
