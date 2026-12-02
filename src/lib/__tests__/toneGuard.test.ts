import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * Tone / vocabulary guard (client test C3/C4): the whole app uses the informal
 * "tu" and the plain word "assistant perso". This scans every user-facing
 * source file so a vouvoiement or a luxury-brochure phrase cannot creep back.
 */
const ROOTS = ["src", "supabase/functions"];
const SKIP = /(__tests__|\.test\.|[/\\]reference[/\\]|legacy|[/\\]dev[/\\]|[/\\]test[/\\]|node_modules)/;

function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (SKIP.test(p)) continue;
    if (e.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(e.name)) out.push(p);
  }
  return out;
}

const VOUS = /(?<![-\w])(vous|votre|vos)(?![-\w])/i;
const IMPERATIVE_VOUS = /\b(Écrivez|Ecrivez|Choisissez|Consultez|Recevez|Pensez|Cliquez|Vérifiez|Déposez|Connectez|Saisissez|Rejoignez|Veuillez|Souhaitez|Voulez|Pouvez)\b|\b(?![Rr]endez-vous)\w+ez-vous\b/;
const LUXURY = /sublim|d'excellence|espace membre|nouvelle adh[ée]sion|accompagnement d'excellence/i;

describe("tone guard: tutoiement + plain vocabulary", () => {
  const files = ROOTS.flatMap((r) => walk(path.resolve(r)));
  it("scans a meaningful number of files", () => expect(files.length).toBeGreaterThan(80));
  it("no vouvoiement and no luxury-brochure wording in user-facing strings", () => {
    const hits: string[] = [];
    for (const f of files) {
      const lines = fs.readFileSync(f, "utf8").split(/\r?\n/);
      lines.forEach((line, i) => {
        // comments are developer-facing; only string/JSX content matters
        const code = line.replace(/\/\/.*$/, "").replace(/\/\*.*?\*\//g, "");
        if (/^\s*(\*|\/\*)/.test(line)) return;
        if (VOUS.test(code) || IMPERATIVE_VOUS.test(code) || LUXURY.test(code)) hits.push(`${path.relative(process.cwd(), f)}:${i + 1}: ${line.trim().slice(0, 110)}`);
      });
    }
    expect(hits).toEqual([]);
  });
});
