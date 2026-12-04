import { useEffect, useRef } from "react";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Accessible confirmation modal (replaces window.confirm / silent destructive actions). Esc cancels. */
export function ConfirmDialog({ open, title, message, confirmLabel = "Confirmer", cancelLabel = "Annuler", onConfirm, onCancel }: ConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onCancel]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 px-5" onClick={onCancel}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-msg" className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <h2 id="confirm-title" className="m-0 text-base font-extrabold text-navy">{title}</h2>
        <p id="confirm-msg" className="mt-2 text-[13px] leading-relaxed text-text-mid">{message}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button ref={cancelRef} onClick={onCancel} className="cursor-pointer rounded-[10px] border border-border bg-white px-4 py-2 text-[13px] font-bold text-text-mid">{cancelLabel}</button>
          <button onClick={onConfirm} className="cursor-pointer rounded-[10px] border-none bg-navy px-4 py-2 text-[13px] font-bold text-white">{confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}
