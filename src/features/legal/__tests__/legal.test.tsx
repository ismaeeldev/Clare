import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { LegalPage } from "../LegalPage";
import { LegalLinks } from "../LegalLinks";
import { PricingNote } from "../PricingNote";
import { PRICE_NOTE } from "../legalConfig";
import { CGU, PRIVACY } from "../legalContent";

const wrap = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe("legal pages (client B7: /cgu and /privacy were 404)", () => {
  it("CGU renders real content: trial, price, cancellation, AI limits", () => {
    wrap(<LegalPage slug="cgu" />);
    expect(screen.getByRole("heading", { level: 1, name: /conditions générales/i })).toBeTruthy();
    const text = document.body.textContent ?? "";
    expect(text).toMatch(/14 jours/);
    expect(text).toMatch(/19,90/);
    expect(text).toMatch(/résilier à tout moment/);
    expect(text).toMatch(/ni un médecin/);
  });
  it("Privacy renders processors, sensitive-data consent, rights and the honest no-E2E statement", () => {
    wrap(<LegalPage slug="privacy" />);
    const text = document.body.textContent ?? "";
    for (const w of ["Supabase", "Anthropic", "Stripe", "CNIL", "Exporter mes données", "Supprimer mon compte"]) expect(text).toContain(w);
    expect(text).toMatch(/données de santé/i);
    expect(text).toMatch(/ne sont pas chiffrés de bout en bout/);
    expect(text).not.toMatch(/\[À compléter\]|TODO/);
  });
  it("cross-links the other page and has a back button", () => {
    wrap(<LegalPage slug="cgu" />);
    expect(screen.getByRole("link", { name: /politique de confidentialité/i }).getAttribute("href")).toBe("/privacy");
    expect(screen.getByRole("button", { name: /retour/i })).toBeTruthy();
  });
  it("footer links point at both pages", () => {
    wrap(<LegalLinks />);
    expect(screen.getByRole("link", { name: /conditions/i }).getAttribute("href")).toBe("/cgu");
    expect(screen.getByRole("link", { name: /confidentialité/i }).getAttribute("href")).toBe("/privacy");
  });
  it("every section has content and no empty strings", () => {
    for (const doc of [CGU, PRIVACY]) {
      for (const s of doc.sections) {
        expect((s.paragraphs?.length ?? 0) + (s.bullets?.length ?? 0)).toBeGreaterThan(0);
        [...(s.paragraphs ?? []), ...(s.bullets ?? [])].forEach((t) => expect(t.trim().length).toBeGreaterThan(5));
      }
    }
  });
});

describe("pricing note (client B8: price and trial invisible)", () => {
  it("shows trial length and price", () => {
    render(<PricingNote />);
    expect(screen.getByTestId("pricing-note").textContent).toContain("14 jours d'essai gratuit");
    expect(PRICE_NOTE).toMatch(/19,90 € \/ mois, sans engagement/);
  });
});
