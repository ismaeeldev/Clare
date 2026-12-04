import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Activity } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/hooks/useAuth";
import { disconnectStrava, fetchIntegrations, startStravaConnect, syncStrava, type IntegrationConnection } from "@/lib/integrationsRepo";

/** Strava row of Réglages › Intégrations. Self-contained: owns its connection state and the ?strava=connected|error return. */
export function StravaCard() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [conn, setConn] = useState<IntegrationConnection | null>(null);
  const [busy, setBusy] = useState<"" | "connecting" | "syncing" | "disconnecting">("");
  const [error, setError] = useState("");
  const [summary, setSummary] = useState("");

  const reload = useCallback(async () => {
    if (!user) return;
    const list = await fetchIntegrations(user.id).catch(() => []);
    setConn(list.find((c) => c.provider === "strava") ?? null);
  }, [user]);

  const doSync = useCallback(async () => {
    setBusy("syncing");
    setError("");
    try {
      const r = await syncStrava();
      setSummary(r.upToDate ? "Déjà à jour." : `${r.imported} activité${r.imported > 1 ? "s" : ""} importée${r.imported > 1 ? "s" : ""}.`);
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "La synchronisation a échoué — réessaie.");
    } finally {
      setBusy("");
    }
  }, [reload]);

  useEffect(() => {
    if (!user) return;
    const outcome = searchParams.get("strava");
    (async () => {
      await reload();
      if (outcome) {
        const next = new URLSearchParams(searchParams);
        next.delete("strava");
        setSearchParams(next, { replace: true });
        if (outcome === "connected") await doSync();
        else setError("La connexion à Strava a échoué ou a été annulée.");
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const connected = conn?.status === "connected";
  const status = connected
    ? conn?.last_synced_at
      ? `Synchronisé ${new Date(conn.last_synced_at).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`
      : "Connecté"
    : conn?.status === "error"
      ? "Erreur de connexion"
      : "Séances de sport";

  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-border/80 bg-slate-50/60 p-3.5" data-testid="strava-card">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-orange-600">
            <Activity className="h-4 w-4" />
          </div>
          <div>
            <p className="text-xs font-bold text-navy">Strava</p>
            <p className="text-[11px] text-meta">{status}</p>
          </div>
        </div>
        {connected && <span className="rounded-md bg-green-soft px-2 py-0.5 text-[11px] font-bold text-green-text">Connecté</span>}
      </div>
      {error && <p role="alert" className="m-0 text-[11px] font-semibold text-red-text">{error}</p>}
      {summary && !error && <p role="status" className="m-0 text-[11px] font-semibold text-green-text">{summary}</p>}
      {connected ? (
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" disabled={busy !== ""} onClick={doSync} className="flex-1 text-[11px] font-bold cursor-pointer">
            {busy === "syncing" ? "Synchronisation..." : "Synchroniser"}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={busy !== ""}
            className="flex-1 text-[11px] font-bold cursor-pointer"
            onClick={async () => {
              setBusy("disconnecting");
              setError("");
              try {
                await disconnectStrava();
                setSummary("");
                await reload();
              } catch (e) {
                setError(e instanceof Error ? e.message : "La déconnexion a échoué — réessaie.");
              } finally {
                setBusy("");
              }
            }}
          >
            {busy === "disconnecting" ? "..." : "Déconnecter"}
          </Button>
        </div>
      ) : (
        <Button
          variant="primary"
          size="sm"
          disabled={busy !== ""}
          className="w-full text-[11px] font-bold cursor-pointer"
          onClick={async () => {
            setBusy("connecting");
            setError("");
            try {
              await startStravaConnect();
            } catch (e) {
              setError(e instanceof Error ? e.message : "La connexion a échoué — réessaie.");
              setBusy("");
            }
          }}
        >
          {busy === "connecting" ? "Redirection..." : conn?.status === "error" ? "Reconnecter" : "Connecter"}
        </Button>
      )}
    </div>
  );
}
