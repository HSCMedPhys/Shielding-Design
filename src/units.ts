// Length units. All internal storage and calculation is in METERS (distances)
// and MILLIMETERS (barrier thicknesses). Units only matter for display/input.

export type LengthUnit = 'ft-in' | 'ft' | 'in' | 'm' | 'cm' | 'mm';

export const LENGTH_UNITS: { id: LengthUnit; label: string }[] = [
  { id: 'ft-in', label: `Feet & inches (12' 6")` },
  { id: 'ft', label: 'Feet (decimal)' },
  { id: 'in', label: 'Inches' },
  { id: 'm', label: 'Meters' },
  { id: 'cm', label: 'Centimeters' },
  { id: 'mm', label: 'Millimeters' },
];

const M_PER: Record<Exclude<LengthUnit, 'ft-in'>, number> = {
  ft: 0.3048,
  in: 0.0254,
  m: 1,
  cm: 0.01,
  mm: 0.001,
};

export function isImperial(u: LengthUnit): boolean {
  return u === 'ft-in' || u === 'ft' || u === 'in';
}

const FRACTIONS: Record<number, string> = { 0.25: '¼', 0.5: '½', 0.75: '¾' };

/** Format a distance given in meters. */
export function formatLength(m: number, unit: LengthUnit): string {
  if (!isFinite(m)) return '—';
  switch (unit) {
    case 'ft-in': {
      const sign = m < 0 ? '-' : '';
      // round to nearest 1/4 inch
      let totalQ = Math.round((Math.abs(m) / 0.0254) * 4);
      const ft = Math.floor(totalQ / 48);
      totalQ -= ft * 48;
      const whole = Math.floor(totalQ / 4);
      const frac = (totalQ % 4) / 4;
      const inch = `${whole}${frac ? FRACTIONS[frac] : ''}"`;
      return ft > 0 ? `${sign}${ft}' ${inch}` : `${sign}${inch}`;
    }
    case 'ft':
      return `${(m / M_PER.ft).toFixed(2)} ft`;
    case 'in':
      return `${(m / M_PER.in).toFixed(1)} in`;
    case 'm':
      return `${m.toFixed(2)} m`;
    case 'cm':
      return `${(m / M_PER.cm).toFixed(1)} cm`;
    case 'mm':
      return `${Math.round(m / M_PER.mm)} mm`;
  }
}

/** Format meters in the "other" system too, e.g. `12' 6" (3.81 m)`. */
export function formatLengthDual(m: number, unit: LengthUnit): string {
  const other: LengthUnit = isImperial(unit) ? 'm' : 'ft-in';
  return `${formatLength(m, unit)} (${formatLength(m, other)})`;
}

/**
 * Parse a user-typed length into meters. Accepts things like:
 *   12' 6"   12'6   12 ft 6 in   12.5 ft   150 in   150"   3.81 m   381 cm   3810 mm
 *   12-6 1/2"  6 1/2"   a bare number, interpreted in `defaultUnit` (feet for ft-in)
 * Returns null if it can't be parsed.
 */
export function parseLength(input: string, defaultUnit: LengthUnit): number | null {
  let s = input.trim().toLowerCase().replace(/[’′]/g, "'").replace(/[”″]/g, '"').replace(/''/g, '"');
  if (!s) return null;

  const num = (t: string): number | null => {
    t = t.trim();
    if (!t) return 0;
    // mixed number: "6 1/2" or "6-1/2"
    let m = t.match(/^(\d+(?:\.\d+)?)[\s-]+(\d+)\/(\d+)$/);
    if (m) return parseFloat(m[1]) + parseInt(m[2]) / parseInt(m[3]);
    m = t.match(/^(\d+)\/(\d+)$/);
    if (m) return parseInt(m[1]) / parseInt(m[2]);
    m = t.match(/^\d*\.?\d+$/);
    if (m) return parseFloat(t);
    return null;
  };

  // metric with explicit unit
  let m = s.match(/^(\d*\.?\d+)\s*(mm|cm|m|meters?|metres?)$/);
  if (m) {
    const v = parseFloat(m[1]);
    const u = m[2].startsWith('mm') ? 'mm' : m[2].startsWith('cm') ? 'cm' : 'm';
    return v * M_PER[u];
  }

  // normalise imperial words to symbols
  s = s
    .replace(/\s*(feet|foot|ft)\b\.?/g, "'")
    .replace(/\s*(inches|inch|in)\b\.?/g, '"');

  // feet and/or inches with symbols
  m = s.match(/^(?:([\d.]+)\s*')?\s*-?\s*(?:([\d.\s/-]+?)\s*"?)?$/);
  if (m && (s.includes("'") || s.includes('"'))) {
    const ft = m[1] ? num(m[1]) : 0;
    const inch = m[2] ? num(m[2]) : 0;
    if (ft === null || inch === null) return null;
    return ft * M_PER.ft + inch * M_PER.in;
  }

  // bare number (possibly a mixed fraction) -> default unit
  const v = num(s);
  if (v === null) return null;
  if (defaultUnit === 'ft-in') return v * M_PER.ft;
  return v * M_PER[defaultUnit];
}

// ---------------- thickness formatting ----------------

export function mmToIn(mm: number): number {
  return mm / 25.4;
}

/** Express inches as nearest fraction with denominator up to `den` (e.g. 1/16"). */
export function inchFraction(inches: number, den = 64): string {
  const n = Math.round(inches * den);
  const whole = Math.floor(n / den);
  let rem = n % den;
  let d = den;
  while (rem && rem % 2 === 0 && d % 2 === 0) {
    rem /= 2;
    d /= 2;
  }
  if (!rem) return `${whole}"`;
  return whole ? `${whole}-${rem}/${d}"` : `${rem}/${d}"`;
}

export function formatThicknessMm(mm: number, unit: LengthUnit, decimals = 2): string {
  if (mm <= 0) return '0';
  const metric = `${mm.toFixed(decimals)} mm`;
  const imp = `${mmToIn(mm).toFixed(3)} in`;
  return isImperial(unit) ? `${imp} (${metric})` : `${metric} (${imp})`;
}
