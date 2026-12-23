import { useState, type ReactNode } from 'react';
import { Collapsible } from '@/components/ui/collapsible';

type CollapsibleSectionProps = {
  isCollapsible: boolean;
  isOpen?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (isOpen: boolean) => void;
  asChild?: boolean;
  className?: string;
  children: ReactNode;
};

export function CollapsibleSection({
  isCollapsible,
  isOpen,
  defaultOpen = false,
  onOpenChange,
  asChild = false,
  className,
  children,
}: CollapsibleSectionProps) {
  const [isOpenInside, setIsOpenInside] = useState(defaultOpen);
  const isShownOpen = !isCollapsible || (isOpen ?? isOpenInside);

  const handleOpenChange = (next: boolean) => {
    setIsOpenInside(next);
    onOpenChange?.(next);
  };

  return (
    <Collapsible
      asChild={asChild}
      open={isShownOpen}
      onOpenChange={handleOpenChange}
      className={className}
    >
      {children}
    </Collapsible>
  );
}
