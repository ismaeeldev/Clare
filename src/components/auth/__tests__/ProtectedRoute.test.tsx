import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Routes, Route, useNavigate } from "react-router-dom";
import { ProtectedRoute, resetOnboardingGateForTests } from "../ProtectedRoute";

const auth = { session: { user: { id: "u1" } } as unknown, user: { id: "u1" } as unknown, loading: false };
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => auth }));

let profileRow: { onboarding_complete: boolean } | null = null;
let profileError: unknown = null;
vi.mock("@/lib/supabase", () => ({
  supabase: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: profileRow, error: profileError }) }) }) }) },
}));

function App({ start }: { start: string }) {
  return (
    <MemoryRouter initialEntries={[start]}>
      <Routes>
        <Route path="/sign-in" element={<div>SIGN-IN</div>} />
        <Route path="/onboarding" element={<ProtectedRoute><Finish /></ProtectedRoute>} />
        <Route path="/home" element={<ProtectedRoute><div>HOME</div></ProtectedRoute>} />
        <Route path="/settings" element={<ProtectedRoute><div>SETTINGS</div></ProtectedRoute>} />
      </Routes>
    </MemoryRouter>
  );
}
function Finish() {
  const nav = useNavigate();
  return <button onClick={() => { profileRow = { onboarding_complete: true }; nav("/home"); }}>FINISH</button>;
}

beforeEach(() => {
  resetOnboardingGateForTests();
  auth.session = { user: { id: "u1" } };
  auth.user = { id: "u1" };
  auth.loading = false;
  profileRow = null;
  profileError = null;
});

describe("onboarding gate (new customers never saw onboarding)", () => {
  it("brand-new account (no profile row) opening /home is sent to /onboarding", async () => {
    render(<App start="/home" />);
    await waitFor(() => expect(screen.getByText("FINISH")).toBeTruthy());
  });
  it("profile with onboarding_complete=false is sent to /onboarding", async () => {
    profileRow = { onboarding_complete: false };
    render(<App start="/home" />);
    await waitFor(() => expect(screen.getByText("FINISH")).toBeTruthy());
  });
  it("completed profile sees the page", async () => {
    profileRow = { onboarding_complete: true };
    render(<App start="/home" />);
    await waitFor(() => expect(screen.getByText("HOME")).toBeTruthy());
  });
  it("Réglages stays reachable before onboarding (export / delete account)", async () => {
    render(<App start="/settings" />);
    await waitFor(() => expect(screen.getByText("SETTINGS")).toBeTruthy());
  });
  it("finishing onboarding then going to /home is NOT bounced back (no stale state)", async () => {
    render(<App start="/home" />);
    await waitFor(() => expect(screen.getByText("FINISH")).toBeTruthy());
    screen.getByText("FINISH").click();
    await waitFor(() => expect(screen.getByText("HOME")).toBeTruthy());
  });
  it("fails OPEN when the profile cannot be read (never locks a user out)", async () => {
    profileError = { message: "network" };
    render(<App start="/home" />);
    await waitFor(() => expect(screen.getByText("HOME")).toBeTruthy());
  });
  it("signed-out visitor goes to sign-in", async () => {
    auth.session = null;
    auth.user = null;
    render(<App start="/home" />);
    await waitFor(() => expect(screen.getByText("SIGN-IN")).toBeTruthy());
  });
});
