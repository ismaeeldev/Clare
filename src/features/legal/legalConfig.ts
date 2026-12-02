/**
 * Publisher details shown on the legal pages. PRODUCT OWNER: fill these in
 * before going live (they are legally required: identity of the publisher and
 * a way to exercise GDPR rights). Empty values are simply not displayed; the
 * pages stay correct without them because the account export / deletion are
 * self-service in Réglages.
 */
export const LEGAL_CONFIG = {
  appName: "Claré",
  /** e.g. "Claré SAS" or the entrepreneur's name — shown as "Éditeur". */
  // Taken from the business name already shown to customers on the Stripe checkout page ("Kaert groupe") and used for the
  // product elsewhere in the project. OWNER: confirm the exact legal name/form (SAS, EI...) or correct it.
  publisherName: "Kaërt Groupe",
  /** Postal address of the publisher. */
  publisherAddress: "",
  /** SIRET / registration number, if any. */
  registrationNumber: "",
  /** Contact for questions and GDPR requests (build-time env, or fill in here). */
  contactEmail: (import.meta.env?.VITE_LEGAL_CONTACT_EMAIL as string | undefined) ?? "",
  /** Bump when the text changes materially (recorded with each sign-up consent). */
  version: "2026-12-01",
  priceLabel: "19,90 € / mois",
  trialDays: 7,
} as const;

export const PRICE_NOTE = `${LEGAL_CONFIG.trialDays} jours d'essai gratuit, sans carte bancaire · puis ${LEGAL_CONFIG.priceLabel}, sans engagement`;
