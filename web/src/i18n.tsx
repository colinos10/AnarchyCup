// ==========================================
// 🌍 Traductions du site
// Le texte français sert de clé : t('Matchs') renvoie « Matches » en anglais.
// Une clé absente d'un dictionnaire s'affiche en français (jamais de trou).
// Variables : t('Bonjour {nom}', { nom }) ; pluriels : tn(n, 'équipe', 'équipes').
// ==========================================
import { useEffect, useRef, useState } from 'react';
import en from './locales/en';
import es from './locales/es';
import pt from './locales/pt';
import ru from './locales/ru';

export const LANGS = [
  { code: 'en', label: 'English', locale: 'en-GB' },
  { code: 'fr', label: 'Français', locale: 'fr-FR' },
  { code: 'es', label: 'Español', locale: 'es-ES' },
  { code: 'pt', label: 'Português', locale: 'pt-BR' },
  { code: 'ru', label: 'Русский', locale: 'ru-RU' }
] as const;
export type Lang = (typeof LANGS)[number]['code'];

const DICTS: Record<Lang, Record<string, string> | null> = { fr: null, en, es, pt, ru };
const STORAGE_KEY = 'ac_lang';

function detect(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && LANGS.some((l) => l.code === saved)) return saved as Lang;
  } catch { /* stockage indisponible */ }
  for (const wanted of navigator.languages || [navigator.language]) {
    const code = String(wanted).slice(0, 2).toLowerCase();
    if (LANGS.some((l) => l.code === code)) return code as Lang;
  }
  return 'fr';
}

let current: Lang = detect();
document.documentElement.lang = current;

export const lang = () => current;
export const locale = () => LANGS.find((l) => l.code === current)!.locale;

const listeners = new Set<(l: Lang) => void>();
export function onLangChange(fn: (l: Lang) => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function setLang(next: Lang) {
  current = next;
  document.documentElement.lang = next;
  try { localStorage.setItem(STORAGE_KEY, next); } catch { /* rien */ }
  listeners.forEach((fn) => fn(next));
}

/** Pour l'application : renvoie la langue et se met à jour quand elle change. */
export function useLang(): Lang {
  const [l, setL] = useState<Lang>(current);
  useEffect(() => onLangChange(setL), []);
  return l;
}

function fill(text: string, vars?: Record<string, string | number>) {
  return vars ? text.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : text;
}

/** Traduit un texte français. */
export function t(fr: string, vars?: Record<string, string | number>): string {
  return fill(DICTS[current]?.[fr] ?? fr, vars);
}

/**
 * Singulier / pluriel. Dans les dictionnaires, la clé est « singulier|pluriel » (en français)
 * et la valeur donne les formes de la langue séparées par « | » dans l'ordre de Intl.PluralRules :
 * one|other (anglais, espagnol, portugais), one|few|many (russe).
 */
export function tn(n: number, one: string, other: string, vars?: Record<string, string | number>): string {
  const all = { n, ...vars };
  const key = `${one}|${other}`;
  const value = DICTS[current]?.[key];
  if (!value) return fill(n === 0 || n === 1 ? one : other, all);
  const forms = value.split('|');
  const cat = new Intl.PluralRules(locale()).select(n);
  const order = current === 'ru' ? ['one', 'few', 'many', 'other'] : ['one', 'other'];
  const idx = Math.max(0, order.indexOf(cat));
  return fill(forms[Math.min(idx, forms.length - 1)], all);
}

/** Menu de langue de l'en-tête. */
export function LanguageMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [open]);

  return (
    <div className="lang" ref={ref}>
      <button className="lang__button" aria-haspopup="listbox" aria-expanded={open} aria-label={t('Langue du site')} onClick={() => setOpen(!open)}>
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z" />
        </svg>
        {current.toUpperCase()}
      </button>
      {open && (
        <ul className="lang__menu" role="listbox" aria-label={t('Langue du site')}>
          {LANGS.map((l) => (
            <li key={l.code}>
              <button role="option" aria-selected={l.code === current} lang={l.code}
                onClick={() => { setOpen(false); if (l.code !== current) setLang(l.code); }}>
                <span className="lang__code">{l.code.toUpperCase()}</span>
                <span>{l.label}</span>
                {l.code === current && <span className="lang__check" aria-hidden="true">✓</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
