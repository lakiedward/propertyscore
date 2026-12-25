import { XIcon, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';

type ConfirmDialogAction =
  { onConfirm: () => void; formId?: never } | { formId: string; onConfirm?: never };

type ConfirmDialogProps = ConfirmDialogAction & {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  pendingLabel?: string;
  cancelLabel?: string;
  tone?: 'default' | 'destructive';
  confirmIcon?: LucideIcon;
  isPending?: boolean;
  isConfirmDisabled?: boolean;
  trigger?: ReactNode;
  footerNote?: ReactNode;
  children?: ReactNode;
};

export function ConfirmDialog({
  isOpen,
  onOpenChange,
  title,
  description,
  confirmLabel,
  pendingLabel,
  cancelLabel,
  tone = 'default',
  confirmIcon: ConfirmIcon,
  isPending = false,
  isConfirmDisabled = false,
  trigger,
  footerNote,
  children,
  onConfirm,
  formId,
}: ConfirmDialogProps) {
  const { t } = useTranslation();

  const handleOpenChange = (open: boolean) => {
    if (!open && isPending) {
      return;
    }
    onOpenChange(open);
  };

  return (
    <AlertDialog open={isOpen} onOpenChange={handleOpenChange}>
      {trigger ? <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger> : null}
      <AlertDialogContent className="max-sm:flex max-sm:max-h-[85svh] max-sm:flex-col max-sm:overflow-hidden">
        <AlertDialogCancel
          type="button"
          variant="ghost"
          size="icon"
          disabled={isPending}
          aria-label={t('actions.close')}
          className="absolute top-3 right-3 text-muted-foreground hover:text-foreground"
        >
          <XIcon aria-hidden />
        </AlertDialogCancel>
        <AlertDialogHeader className="max-sm:shrink-0 sm:pr-10">
          <AlertDialogTitle className="max-sm:px-10">{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {children ? (
          <div className="max-sm:-mx-6 max-sm:min-h-0 max-sm:flex-1 max-sm:overflow-y-auto max-sm:overscroll-contain max-sm:px-6 sm:contents">
            {children}
          </div>
        ) : null}
        {footerNote ? <div className="max-sm:shrink-0">{footerNote}</div> : null}
        <AlertDialogFooter className="max-sm:shrink-0">
          <AlertDialogCancel type="button" disabled={isPending}>
            {cancelLabel ?? t('actions.cancel')}
          </AlertDialogCancel>
          <Button
            type={formId ? 'submit' : 'button'}
            form={formId}
            variant={tone === 'destructive' ? 'destructive' : 'default'}
            disabled={isPending || isConfirmDisabled}
            aria-busy={isPending}
            className="max-sm:h-auto max-sm:min-h-control max-sm:py-2 max-sm:whitespace-normal"
            onClick={onConfirm}
          >
            {ConfirmIcon ? <ConfirmIcon aria-hidden /> : null}
            {isPending && pendingLabel ? pendingLabel : confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
