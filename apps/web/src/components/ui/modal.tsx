import { X } from 'lucide-react';
import { type ReactNode, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  maxWidth?: 'md' | 'lg' | '2xl' | '4xl';
  hideChromeOnPrint?: boolean;
}

const MAX_WIDTH_CLASS: Record<NonNullable<ModalProps['maxWidth']>, string> = {
  md: 'max-w-md',
  lg: 'max-w-lg',
  '2xl': 'max-w-2xl',
  '4xl': 'max-w-4xl',
};

const openModalStack: symbol[] = [];

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  maxWidth = 'lg',
  hideChromeOnPrint = false,
}: ModalProps) {
  useEffect(() => {
    if (!open) {
      return;
    }

    const modalId = Symbol('modal');
    openModalStack.push(modalId);

    function handleKeyDown(event: KeyboardEvent) {
      if (
        event.key === 'Escape' &&
        openModalStack[openModalStack.length - 1] === modalId
      ) {
        onClose();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      const idx = openModalStack.lastIndexOf(modalId);
      if (idx !== -1) {
        openModalStack.splice(idx, 1);
      }
    };
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  return (
    <div
      className={cn(
        'fixed inset-0 z-50 flex items-center justify-center bg-foreground/45 p-3 backdrop-blur-sm sm:p-4',
        hideChromeOnPrint &&
          'print:static print:block print:bg-white print:p-0 print:backdrop-blur-none print:overflow-visible',
      )}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className={cn(
          'flex max-h-[90vh] w-full flex-col rounded-xl border border-border bg-card shadow-xl',
          MAX_WIDTH_CLASS[maxWidth],
          hideChromeOnPrint &&
            'print-surface print:max-h-none print:overflow-visible print:border-0 print:shadow-none',
        )}
      >
        <div
          className={cn(
            'flex items-start justify-between gap-3 border-b border-border px-5 py-4',
            hideChromeOnPrint && 'no-print',
          )}
        >
          <div className="space-y-0.5">
            <h3 className="text-base font-bold text-foreground sm:text-lg">{title}</h3>
            {description ? (
              <p className="text-xs text-muted-foreground sm:text-sm">{description}</p>
            ) : null}
          </div>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="إغلاق النافذة"
            className="shrink-0"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div
          className={cn(
            'flex-1 overflow-y-auto px-5 py-4',
            hideChromeOnPrint && 'print:overflow-visible print:p-0',
          )}
        >
          {children}
        </div>

        {footer ? (
          <div
            className={cn(
              'flex flex-wrap items-center justify-end gap-2 border-t border-border bg-muted/20 px-5 py-3',
              hideChromeOnPrint && 'no-print',
            )}
          >
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}
