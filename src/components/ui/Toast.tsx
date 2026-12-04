import { useEffect } from "react";

interface ToastProps {
  message: string;
  onClose: () => void;
  durationMs?: number;
}

/** Small accessible confirmation toast (role=status), auto-dismisses. Render only when message is non-empty. */
export function Toast({ message, onClose, durationMs = 4500 }: ToastProps) {
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(onClose, durationMs);
    return () => clearTimeout(t);
  }, [message, durationMs, onClose]);
  if (!message) return null;
  return (
    <div role="status" aria-live="polite" className="fixed bottom-24 left-1/2 z-[110] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 rounded-xl bg-navy px-4 py-3 text-center text-[13px] font-bold text-white shadow-xl lg:bottom-8">
      {message}
    </div>
  );
}
