import { EN, EN_MESSAGES } from './i18n.en';

/**
 * Zweisprachige Oberfläche (Englisch und Deutsch).
 *
 * Schlüssel sind die deutschen Originaltexte, Platzhalter stehen in
 * geschweiften Klammern: `{name}`. `{n|Tag|Tage}` wählt Einzahl oder Mehrzahl
 * nach dem Wert von `n`. Fehlt eine Übersetzung, bleibt der deutsche Text
 * stehen. Die Simulation im Worker schreibt ihre Meldungen weiter auf
 * Deutsch; `tx` übersetzt fertige Texte über die Vorlagen im Wörterbuch.
 */

export type Lang = 'en' | 'de';

const LANG_KEY = 'waterwake.lang';

function loadLang(): Lang {
  try {
    const v = window.localStorage.getItem(LANG_KEY);
    if (v === 'de' || v === 'en') return v;
  } catch {
    // kein Speicher: Vorgabe
  }
  return 'en';
}

let lang: Lang = loadLang();

export function getLang(): Lang {
  return lang;
}

export function setLang(l: Lang): void {
  lang = l;
  try {
    window.localStorage.setItem(LANG_KEY, l);
  } catch {
    // dann eben nur für diese Sitzung
  }
  applyDocumentLang();
}

/** <html lang> und Titel passend zur Sprache setzen */
export function applyDocumentLang(): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = lang;
}

/** Gebietsschema für Zahlen und Datum */
export function locale(): string {
  return lang === 'de' ? 'de-DE' : 'en-GB';
}

type Params = Record<string, string | number>;

const PLACEHOLDER = /\{(\w+)(?:\|([^|}]*)\|([^}]*))?\}/g;

function fill(tpl: string, params?: Params): string {
  if (!params) return tpl;
  return tpl.replace(PLACEHOLDER, (m, name: string, one?: string, many?: string) => {
    const v = params[name];
    if (v === undefined) return m;
    if (one !== undefined && many !== undefined) return Number(v) === 1 ? one : many;
    return String(v);
  });
}

/** Text mit deutschem Schlüssel in der eingestellten Sprache */
export function t(de: string, params?: Params): string {
  if (lang === 'de') return fill(de, params);
  return fill(EN[de] ?? de, params);
}

// --- fertige deutsche Texte übersetzen (Meldungen aus der Simulation) -----------

interface Pattern {
  re: RegExp;
  names: string[];
  en: string;
  literal: number;
}

let patterns: Pattern[] | null = null;

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function compile(): Pattern[] {
  const out: Pattern[] = [];
  for (const [de, en] of Object.entries(EN_MESSAGES)) {
    if (!de.includes('{')) continue;
    // Vorlagen mit Einzahl/Mehrzahl-Auswahl lassen sich nicht rückwärts lesen
    if (/\{\w+\|/.test(de)) continue;
    const names: string[] = [];
    let src = '';
    let last = 0;
    let literal = 0;
    for (const m of de.matchAll(/\{(\w+)\}/g)) {
      const lit = de.slice(last, m.index);
      src += escapeRe(lit);
      literal += lit.length;
      src += '(.+?)';
      names.push(m[1]);
      last = m.index! + m[0].length;
    }
    const tail = de.slice(last);
    src += escapeRe(tail);
    literal += tail.length;
    if (literal === 0) continue;
    out.push({ re: new RegExp(`^${src}$`, 's'), names, en, literal });
  }
  // genauere Vorlagen (mehr fester Text) zuerst
  out.sort((a, b) => b.literal - a.literal);
  return out;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 7.11.2026 → 7 Nov 2026 */
function dateEn(d: string, m: string, y: string): string {
  return `${Number(d)} ${MONTHS[Number(m) - 1] ?? m} ${y}`;
}

function txPart(v: string, depth: number): string {
  if (v === '' || /^[\d.,\s%/+-]+$/.test(v)) {
    const date = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(v);
    return date ? dateEn(date[1], date[2], date[3]) : v;
  }
  if (EN[v] !== undefined) return EN[v];
  if (v.includes(', ')) return v.split(', ').map((p) => txPart(p, depth + 1)).join(', ');
  const num = /^(\d+(?:[.,]\d+)?) (.+)$/s.exec(v);
  if (num) return `${num[1]} ${txPart(num[2], depth + 1)}`;
  return depth > 6 ? v : translate(v, depth + 1);
}

function translate(text: string, depth: number): string {
  const direct = EN[text];
  if (direct !== undefined) return direct;
  patterns ??= compile();
  for (const p of patterns) {
    const m = p.re.exec(text);
    if (!m) continue;
    const params: Params = {};
    p.names.forEach((n, i) => {
      params[n] = txPart(m[i + 1], depth);
    });
    return fill(p.en, params);
  }
  return text;
}

/** Fertigen deutschen Text (aus Simulation, Spielstand oder Daten) in die eingestellte Sprache bringen */
export function tx(text: string): string {
  if (lang === 'de' || !text) return text;
  return translate(text, 0);
}
