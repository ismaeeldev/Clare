import { describe, it, expect, beforeEach, vi } from "vitest";
import { demarrerDictee } from "../../hooks/useDictation";

type Res = [string, boolean][];
let instance: { onstart?: () => void; onresult?: (e: unknown) => void; onerror?: (e: { error: string }) => void; onend?: () => void; start: () => void; stop: () => void };

beforeEach(() => {
  class SR {
    lang = "";
    continuous = false;
    interimResults = false;
    onstart?: () => void;
    onresult?: (e: unknown) => void;
    onerror?: (e: { error: string }) => void;
    onend?: () => void;
    constructor() {
      instance = this as unknown as typeof instance;
    }
    start() {
      this.onstart?.();
    }
    stop() {
      this.onend?.();
    }
  }
  (window as unknown as Record<string, unknown>).SpeechRecognition = SR;
});

const emit = (parts: Res) => instance.onresult?.({ results: parts.map(([t, f]) => Object.assign([{ transcript: t }], { isFinal: f })) });

describe("dictation (client: voice could not be tested on a real phone)", () => {
  it("re-delivered final results never stack a sentence twice", () => {
    const seen: string[] = [];
    demarrerDictee({ onTexte: (t) => seen.push(t) });
    emit([["je suis", false]]);
    emit([["je suis pressé", true]]);
    emit([["je suis pressé", true], ["d'aller au rendez-vous", false]]);
    expect(seen.at(-1)).toBe("je suis pressé d'aller au rendez-vous");
    expect(seen.join("|")).not.toMatch(/pressé je suis pressé/);
  });
  it("sentences from successive sessions are joined once, in order, and keep the initial text", () => {
    const seen: string[] = [];
    demarrerDictee({ texteInitial: "Bonjour", onTexte: (t) => seen.push(t) });
    emit([["première phrase", true]]);
    instance.onend?.(); // browser ends the session -> auto restart
    emit([["deuxième phrase", true]]);
    expect(seen.at(-1)).toBe("Bonjour première phrase deuxième phrase");
  });
  it("microphone refused -> clear French message and recognition stops", () => {
    const onErreur = vi.fn();
    const onEtat = vi.fn();
    demarrerDictee({ onTexte: () => {}, onErreur, onEtat });
    instance.onerror?.({ error: "not-allowed" });
    expect(onErreur).toHaveBeenCalledWith(expect.stringMatching(/Micro refusé/));
    expect(onEtat).toHaveBeenLastCalledWith(false);
    onEtat.mockClear();
    instance.onend?.(); // must NOT auto-restart after an error
    expect(onEtat).toHaveBeenLastCalledWith(false);
  });
  it("harmless errors (no-speech) are ignored", () => {
    const onErreur = vi.fn();
    demarrerDictee({ onTexte: () => {}, onErreur });
    instance.onerror?.({ error: "no-speech" });
    expect(onErreur).not.toHaveBeenCalled();
  });
  it("no Web Speech API -> message and null controller", () => {
    delete (window as unknown as Record<string, unknown>).SpeechRecognition;
    const onErreur = vi.fn();
    expect(demarrerDictee({ onTexte: () => {}, onErreur })).toBeNull();
    expect(onErreur).toHaveBeenCalledWith(expect.stringMatching(/pas disponible/));
  });
});
