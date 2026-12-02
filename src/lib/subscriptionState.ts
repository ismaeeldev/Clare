/**
 * Effective subscription state — what the user actually has TODAY, not just
 * the raw `subscriptions.status` column.
 *
 * Client test B9: an account showed "Abonnement actif, prochain renouvellement
 * le 25 octobre 2026" on 27 November, because the status column is only ever
 * changed by the Stripe webhook and nothing looked at the date. Rules (mirrored
 * server-side in supabase/functions/_shared/entitlement.ts, which is the real
 * access gate; this is the display/UX mirror):
 *  - trialing past its end        -> trial_expired (no access)
 *  - active, end passed < 3 days  -> renewing      (access kept: webhook lag at a renewal boundary)
 *  - active, end passed >= 3 days -> expired       (no access; Stripe would have flipped the status if it were paid)
 */
export const ACTIVE_GRACE_DAYS = 3;

export type EffectiveStatus = "trialing" | "active" | "past_due" | "canceled" | "incomplete" | "trial_expired" | "renewing" | "expired" | null;

export function effectiveStatus(sub: { status: string | null; current_period_end: string | null } | null, now: Date = new Date()): EffectiveStatus {
  if (!sub?.status) return null;
  const end = sub.current_period_end ? new Date(sub.current_period_end).getTime() : null;
  if (sub.status === "trialing" && end !== null && end < now.getTime()) return "trial_expired";
  if (sub.status === "active" && end !== null && end < now.getTime()) {
    return now.getTime() - end > ACTIVE_GRACE_DAYS * 86_400_000 ? "expired" : "renewing";
  }
  return sub.status as EffectiveStatus;
}

export function hasAccess(status: EffectiveStatus): boolean {
  return status === "active" || status === "trialing" || status === "renewing";
}
