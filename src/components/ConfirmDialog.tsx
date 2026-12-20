import React, { useEffect } from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: React.ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  secondaryAction?: {
    label: string;
    onClick: () => void;
  };
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'ሰርዝ / ተው',
  tone = 'danger',
  secondaryAction,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      className="no-print animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-[#0F3D2E]/45 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="animate-reveal w-full max-w-md rounded-2xl border border-[#E2DCCE] bg-[#FCFBF7] p-5 shadow-xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                tone === 'danger'
                  ? 'border-[#E2BABA] bg-[#F9EBEB] text-[#A83232]'
                  : 'border-[#E5C98E] bg-[#F7F0DE] text-[#9B7722]'
              }`}
            >
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h3
                id="confirm-dialog-title"
                className="text-base font-bold text-[#0F3D2E]"
              >
                {title}
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={onCancel}
            aria-label="ዝጋ"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#6E7D77] hover:bg-[#EFEADF] hover:text-[#1A2420]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-2.5 text-sm leading-relaxed text-[#52615B]">
          {description}
        </div>

        {secondaryAction && (
          <div className="mt-4 border-t border-[#E2DCCE] pt-3">
            <button
              type="button"
              onClick={secondaryAction.onClick}
              className="inline-flex min-h-[38px] w-full items-center justify-center rounded-lg border border-[#CEC6B3] bg-white px-3 text-xs font-semibold text-[#0F3D2E] transition-colors hover:bg-[#E9F0EC]"
            >
              {secondaryAction.label}
            </button>
          </div>
        )}

        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-[42px] items-center justify-center rounded-lg border border-[#CEC6B3] bg-white px-4 text-xs font-medium text-[#1A2420] transition-colors hover:border-[#0F3D2E]/40"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`inline-flex min-h-[42px] items-center justify-center rounded-lg px-5 text-xs font-semibold text-[#FCFBF7] transition-colors ${
              tone === 'danger'
                ? 'bg-[#A83232] hover:bg-[#8d2828]'
                : 'bg-[#0F3D2E] hover:bg-[#0B2F23]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
