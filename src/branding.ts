// Report branding (company identity printed on the final report).
// Stored in each project (so a saved project file reproduces its report), with an
// optional personal default kept in this browser for new projects.

import opLogo from './assets/onephysics-logo.png';
import opLogoWhite from './assets/onephysics-logo-white.png';
import unmLogo from './assets/unm-logo.png';
import unmLogoWhite from './assets/unm-logo-white.png';

export interface Branding {
  companyName: string;
  tagline: string;
  /** logo image as a data URL */
  logo: string | null;
  /** optional light/white version of the logo for the colored cover band */
  logoOnDark?: string | null;
  /** cover page style: light (logo on white) or band (logo on a brand-colored band) */
  coverStyle?: 'light' | 'band';
  primary: string;
  accent: string;
  font: 'sans' | 'modern' | 'serif';
  address: string;
  phone: string;
  email: string;
  website: string;
  /** printed at the bottom of the cover and sign-off page */
  footerNote: string;
}

export const FONT_STACKS: Record<Branding['font'], { label: string; css: string }> = {
  sans: { label: 'Classic sans (Helvetica/Arial)', css: '"Helvetica Neue", Helvetica, Arial, sans-serif' },
  modern: { label: 'Modern sans (Segoe UI/Inter)', css: 'Inter, "Segoe UI", Roboto, system-ui, sans-serif' },
  serif: { label: 'Serif (Georgia)', css: 'Georgia, Cambria, "Times New Roman", serif' },
};

/**
 * Which built-in branding this build ships with. Chosen at build time:
 *   npm run build          -> One Physics (default)
 *   npm run build:unm      -> University of New Mexico (VITE_BRAND=unm)
 * Only the default report branding differs between builds; the app is identical.
 */
export type BrandId = 'onephysics' | 'unm';
export const BUILD_BRAND: BrandId = import.meta.env.VITE_BRAND === 'unm' ? 'unm' : 'onephysics';

/** Short name of the built-in branding, for UI labels ("reset to …"). */
export const BUILT_IN_BRAND_LABEL = BUILD_BRAND === 'unm' ? 'UNM' : 'One Physics';

/** Built-in branding: University of New Mexico (Cherry #BA0C2F, Lobo Gray #63666A). */
export function unmBranding(): Branding {
  return {
    companyName: 'The University of New Mexico',
    tagline: '',
    logo: unmLogo,
    logoOnDark: unmLogoWhite,
    coverStyle: 'light',
    primary: '#ba0c2f',
    accent: '#63666a',
    font: 'modern',
    address: '',
    phone: '',
    email: '',
    website: 'unm.edu',
    footerNote: '',
  };
}

/** Built-in branding for this build. */
export function defaultBranding(): Branding {
  return BUILD_BRAND === 'unm' ? unmBranding() : onePhysicsBranding();
}

/** Built-in branding: One Physics (logo blue #3A83C0). */
export function onePhysicsBranding(): Branding {
  return {
    companyName: 'One Physics',
    tagline: '',
    logo: opLogo,
    logoOnDark: opLogoWhite,
    coverStyle: 'light',
    primary: '#3a83c0',
    accent: '#1e4f7a',
    font: 'modern',
    address: '',
    phone: '',
    email: '',
    website: 'onephysics.com',
    footerNote: '',
  };
}

/** Blank branding (no company identity). */
export function blankBranding(): Branding {
  return { ...defaultBranding(), companyName: '', logo: null, logoOnDark: null, primary: '#1f3a5f', accent: '#2a9d8f', website: '' };
}

/** Darken a hex color by a fraction (0–1), for readable table headers on light brand colors. */
export function shade(hex: string, f: number): string {
  const m = hex.replace('#', '').match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!m) return hex;
  return '#' + m.slice(1).map((x) => Math.round(parseInt(x, 16) * (1 - f)).toString(16).padStart(2, '0')).join('');
}

// Each build keeps its own saved default, so a One Physics default saved in one build
// never overrides the UNM branding of the other when both are opened from the same disk.
const KEY = BUILD_BRAND === 'onephysics' ? 'shieldplan-branding-default' : `shieldplan-branding-default-${BUILD_BRAND}`;

export function loadSavedBranding(): Branding | null {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    return raw ? { ...defaultBranding(), ...JSON.parse(raw) } : null;
  } catch {
    return null;
  }
}

export function saveBrandingDefault(b: Branding): boolean {
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(b));
    return true;
  } catch {
    return false;
  }
}

/** Escape text for use inside a CSS string literal (page margin boxes). */
export function cssString(s: string): string {
  return '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ') + '"';
}

/** Readable text color (black/white) on a given background. */
export function onColor(hex: string): string {
  const m = hex.replace('#', '').match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!m) return '#fff';
  const [r, g, b] = m.slice(1).map((x) => parseInt(x, 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return L > 0.4 ? '#111' : '#fff';
}

/** Read an image file into a data URL, downscaled to at most `max` px on the long side (PNG keeps transparency). */
export async function readLogo(file: File, max = 800): Promise<string> {
  const src = await new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as string);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(file);
  });
  if (file.type === 'image/svg+xml') return src;
  const img = await new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error('Could not read the logo image'));
    i.src = src;
  });
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  if (k === 1) return src;
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * k);
  c.height = Math.round(img.naturalHeight * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/png');
}
