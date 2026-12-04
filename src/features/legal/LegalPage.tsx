import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { Logo } from "@/components/ui/Logo";
import { LEGAL_DOCS, type LegalDoc } from "./legalContent";

/**
 * Public legal page (no login required) — /cgu and /privacy. Client test
 * B7: both URLs used to return "Page introuvable".
 */
export function LegalPage({ slug }: { slug: LegalDoc["slug"] }) {
  const doc = LEGAL_DOCS[slug];
  const others = (Object.values(LEGAL_DOCS) as LegalDoc[]).filter((d) => d.slug !== slug);
  const navigate = useNavigate();
  return (
    <div className="min-h-dvh bg-bg px-4 py-8 font-ui sm:px-6">
      <main className="mx-auto max-w-[720px] rounded-2xl border border-border/80 bg-white p-6 shadow-sm sm:p-8">
        <div className="mb-6 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => (window.history.length > 1 ? navigate(-1) : navigate("/"))}
            className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 border-none bg-transparent text-body-sm font-bold text-navy hover:underline"
          >
            <ArrowLeft size={16} /> Retour
          </button>
          <Logo size={20} />
        </div>
        <h1 className="m-0 font-display text-display-sm font-extrabold text-navy">{doc.title}</h1>
        <p className="mt-2 text-body-sm text-text-mid">{doc.intro}</p>
        {doc.sections.map((s) => (
          <section key={s.title} className="mt-6">
            <h2 className="m-0 text-body font-extrabold text-navy">{s.title}</h2>
            {s.paragraphs?.map((p) => (
              <p key={p} className="mt-2 text-body-sm leading-relaxed text-text">
                {p}
              </p>
            ))}
            {s.bullets && (
              <ul className="mt-2 list-disc pl-5 text-body-sm leading-relaxed text-text">
                {s.bullets.map((b) => (
                  <li key={b} className="mt-1">
                    {b}
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
        <p className="mt-8 border-t border-border/70 pt-4 text-body-sm text-text-mid">
          Voir aussi :{" "}
          {others.map((o, i) => (
            <span key={o.slug}>
              {i > 0 ? " · " : ""}
              <Link to={`/${o.slug}`} className="font-bold text-navy underline-offset-4 hover:underline">
                {o.title}
              </Link>
            </span>
          ))}
        </p>
      </main>
    </div>
  );
}
