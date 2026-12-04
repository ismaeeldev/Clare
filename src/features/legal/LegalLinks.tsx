import { Link } from "react-router-dom";

/** Footer links to the two legal pages — used on auth screens, Settings and Billing. */
export function LegalLinks({ className = "" }: { className?: string }) {
  return (
    <nav aria-label="Informations légales" className={`flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-caption text-meta ${className}`}>
      <Link to="/cgu" className="inline-flex min-h-8 items-center font-semibold underline-offset-4 hover:text-navy hover:underline">
        Conditions d'utilisation
      </Link>
      <Link to="/privacy" className="inline-flex min-h-8 items-center font-semibold underline-offset-4 hover:text-navy hover:underline">
        Politique de confidentialité
      </Link>
      <Link to="/mentions-legales" className="inline-flex min-h-8 items-center font-semibold underline-offset-4 hover:text-navy hover:underline">
        Mentions légales
      </Link>
    </nav>
  );
}
