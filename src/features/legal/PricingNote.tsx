import { Sparkles } from "lucide-react";
import { PRICE_NOTE } from "./legalConfig";

/** Always-visible price + trial statement (client test B8: neither appeared anywhere before login). */
export function PricingNote({ className = "" }: { className?: string }) {
  return (
    <p
      data-testid="pricing-note"
      className={`m-0 flex items-start justify-center gap-1.5 rounded-xl border border-gold/25 bg-gold-soft/60 px-3 py-2 text-center text-[12px] font-semibold leading-snug text-gold-text ${className}`}
    >
      <Sparkles size={13} className="mt-[1px] shrink-0 text-gold" aria-hidden="true" />
      <span>{PRICE_NOTE}</span>
    </p>
  );
}
