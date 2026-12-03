import { useEffect, useState, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { Skeleton } from "@/components/ui/Skeleton";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/lib/supabase";

/**
 * ProtectedRoute — Step 2.3's Master Prompt task 2 ("session-check wrapper
 * (protected route component)"). Wraps any route element: while the auth
 * listener hasn't reported its first state yet, shows a loading skeleton
 * (not a flash of the sign-in screen or the protected content); once
 * resolved, either renders children or redirects to /sign-in carrying the
 * current path as router state so SignInScreen can return here after auth
 * (per 04_ApplicationFlow.md §2.1's "unauthenticated deep-link... return to
 * intended route after auth" edge case).
 *
 * Onboarding gate (final audit): a brand-new account was signed in (sign-up
 * with e-mail confirmation off, or a sign-in right after) and the guest-route
 * redirect sent it straight to /home, so NEW CUSTOMERS NEVER SAW ONBOARDING:
 * no profile (sector, diet, calorie target...), every AI answer generic, ten
 * modules and no guidance (the client's E7). Now any signed-in user whose
 * profile is not onboarding_complete is sent to /onboarding, except on the
 * routes that must stay reachable (the onboarding itself, Réglages for
 * export/delete, Abonnement). Fails OPEN if the profile cannot be read, so a
 * network hiccup can never lock a user out.
 */
const ONBOARDING_EXEMPT = ["/onboarding", "/settings", "/billing"];
// Once a user is known to be onboarded this stays true for the page session (no skeleton flash on every navigation).
const completedUsers = new Set<string>();

type Gate = "checking" | "complete" | "incomplete";

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { session, user, loading } = useAuth();
  const location = useLocation();
  const exempt = ONBOARDING_EXEMPT.some((p) => location.pathname === p || location.pathname.startsWith(p + "/"));
  const userId = user?.id ?? session?.user?.id ?? null;
  // Each result is tied to the navigation (location.key) that requested it, so a stale "incomplete" can never bounce a user who just finished onboarding.
  const [gate, setGate] = useState<{ userId: string; navKey: string; value: Gate } | null>(null);
  const navKey = location.key;

  useEffect(() => {
    if (!userId || exempt || completedUsers.has(userId)) return;
    let cancelled = false;
    (async () => {
      try {
        const { data, error } = await supabase.from("profiles").select("onboarding_complete").eq("user_id", userId).maybeSingle();
        if (cancelled) return;
        if (error) {
          setGate({ userId, navKey, value: "complete" }); // fail open
          return;
        }
        if (data?.onboarding_complete === true) completedUsers.add(userId);
        setGate({ userId, navKey, value: data?.onboarding_complete === true ? "complete" : "incomplete" });
      } catch {
        if (!cancelled) setGate({ userId, navKey, value: "complete" }); // fail open
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, exempt, navKey]);

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-bg">
        <Skeleton width={200} height={24} />
      </div>
    );
  }

  if (!session) {
    return <Navigate to="/sign-in" state={{ from: location.pathname }} replace />;
  }

  if (userId && !exempt && !completedUsers.has(userId)) {
    const current = gate && gate.userId === userId && gate.navKey === navKey ? gate.value : "checking";
    if (current === "checking") {
      return (
        <div className="flex min-h-dvh items-center justify-center bg-bg">
          <Skeleton width={200} height={24} />
        </div>
      );
    }
    if (current === "incomplete") {
      return <Navigate to="/onboarding" replace />;
    }
  }

  return <>{children}</>;
}

/** Test helper: forget the per-session "already onboarded" memory. */
export function resetOnboardingGateForTests(): void {
  completedUsers.clear();
}
