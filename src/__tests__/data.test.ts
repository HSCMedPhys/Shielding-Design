import { describe, expect, it } from 'vitest';
import fixture from './fixtures/ncrp147_fits.json';
import { dataDifferences, defaultDataTables, DERIVED_DEFAULTS, isSecondaryOnly, MATERIALS, SPREADSHEET_CORRECTIONS, type DistributionId } from '../ncrp147';

// fixture = values extracted from the user-supplied fitting_parameters.xlsx; the built-in defaults are that
// file with the corrections where it disagrees with the NCRP 147 report applied on top.
function setPath(f: Record<string, any>, path: string, value: unknown, spreadsheet: unknown) {
  const keys = path.split('.');
  let t: any = f;
  for (const k of keys.slice(0, -1)) t = Array.isArray(t) ? t.find((e: any) => String(e.kvp) === k).fits : t[k];
  const last = keys[keys.length - 1];
  expect(t[last] ?? null).toEqual(spreadsheet ?? null); // records the right spreadsheet value
  t[last] = structuredClone(value);
}
function expected(): Record<string, any> {
  const f = structuredClone(fixture) as Record<string, any>;
  for (const o of SPREADSHEET_CORRECTIONS) setPath(f, o.path, o.value, o.spreadsheet);
  for (const o of DERIVED_DEFAULTS) setPath(f, o.path, o.value, undefined); // derived values only fill blanks
  return f;
}

describe('built-in NCRP 147 data = fitting_parameters.xlsx + corrections from the NCRP 147 report', () => {
  const d = defaultDataTables();
  const fx = expected();
  for (const id of ['rad_all', 'rad_chest_bucky', 'rad_floor_other', 'fluoro_rf', 'rad_rf', 'cardiac_angio', 'periph_angio', 'mammo'] as DistributionId[]) {
    it(id, () => {
      const f = fx[id];
      const x = d.distributions[id];
      expect(x.kp1).toBe(f.kp1);
      expect(x.ksecSide).toBe(f.ksecSide);
      expect(x.ksecFwdBack).toBe(f.ksecFwdBack);
      expect(x.primaryFit).toEqual(f.primaryFit);
      expect(x.secondaryFit).toEqual(f.secondaryFit);
    });
  }
  it('values checked against the NCRP 147 report (Tables 4.5, 4.7, C.1)', () => {
    expect(d.distributions.rad_all.ksecFwdBack).toBe(0.049);
    expect(d.distributions.rad_all.secondaryFit.lead).toEqual({ alpha: 2.298, beta: 17.38, gamma: 0.6193 });
    expect(d.distributions.rad_chest_bucky.ksecFwdBack).toBe(0.0073);
    expect(d.distributions.chest_room.kp1).toBe(1.2);
    expect(d.distributions.chest_room.ksecSide).toBe(0.0027);
  });
  it('neuroangiography defaults = peripheral angiography (NCRP 147 Tables 4.7/C.1 footnote)', () => {
    const n = d.distributions.neuro_angio;
    const f = fx.periph_angio;
    expect([n.kp1, n.ksecSide, n.ksecFwdBack]).toEqual([f.kp1, f.ksecSide, f.ksecFwdBack]);
    expect(n.primaryFit).toEqual(f.primaryFit);
    expect(n.secondaryFit).toEqual(f.secondaryFit);
  });
  it('preshielding', () => expect(d.preshield).toEqual(fx._preshield));
  it('derived values follow their stated basis', () => {
    expect(d.distributions.rad_all.kp1).toBeCloseTo(d.distributions.rad_chest_bucky.kp1! + d.distributions.rad_floor_other.kp1!, 12);
    expect(d.preshield.bucky.glass).toBeCloseTo(d.preshield.bucky.concrete! * 1.2, 12);
    expect(d.preshield.crossTable.glass).toBeCloseTo(d.preshield.crossTable.concrete! * 1.2, 12);
  });
  it('every default table value is filled in', () => {
    const gaps: string[] = [];
    for (const x of Object.values(d.distributions)) {
      for (const k of ['kp1', 'ksecSide', 'ksecFwdBack'] as const) {
        // the only intentional blanks: fluoro/angio have no primary (beam intercepted by the image receptor)
        if (x[k] == null && !(isSecondaryOnly(x.id) && k === 'kp1')) gaps.push(`${x.name}.${k}`);
      }
      for (const m of MATERIALS) for (const w of ['primaryFit', 'secondaryFit'] as const) if (!x[w][m.id]) gaps.push(`${x.name}.${w}.${m.id}`);
    }
    for (const k of ['bucky', 'crossTable'] as const) for (const m of MATERIALS) if (d.preshield[k][m.id] == null) gaps.push(`preshield.${k}.${m.id}`);
    expect(gaps).toEqual([]);
    for (const id of ['fluoro_rf', 'cardiac_angio', 'periph_angio', 'neuro_angio', 'mammo', 'dbt'] as DistributionId[]) expect(d.distributions[id].kp1).toBeNull();
  });
  it('dataDifferences detects edits', () => {
    const e = defaultDataTables();
    expect(dataDifferences(e, d)).toEqual([]);
    e.distributions.rad_all.secondaryFit.lead!.beta = 17.3;
    e.distributions.rad_chest_bucky.ksecFwdBack = 0.0069;
    expect(dataDifferences(e, d)).toEqual(['Rad Room (all barriers): secondary fit, Lead', 'Rad Room (chest bucky): Ksec fwd/back']);
  });
});

describe('notes on built-in values', () => {
  it('lists derived values while they are in use', async () => {
    const { builtInValueNotes } = await import('../ncrp147');
    const d = defaultDataTables();
    const n = builtInValueNotes(d);
    expect(n).toHaveLength(9); // + gypsum and wood preshielding (bucky, cross-table), not in NCRP 147 Table 4.6
    expect(n.join('\n')).toMatch(/Wood preshielding \(bucky\) 576 mm: not in NCRP 147 Table 4.6/);
    expect(n.join('\n')).toMatch(/Peripheral Angiography also apply to Neuroangiography/);
    expect(n.join('\n')).toMatch(/Kp¹ = chest bucky 2.3 \+ floor\/other barriers 5.2/);
    expect(n.join('\n')).toMatch(/Mammography Ksec¹ = 0.036/);
    d.distributions.mammo.ksecSide = 0.011; // back to the Table 4.7 body value -> note disappears
    expect(builtInValueNotes(d)).toHaveLength(8);
    d.distributions.neuro_angio.ksecSide = 1.0; // edited neuro data -> the "= peripheral" note no longer applies
    expect(builtInValueNotes(d)).toHaveLength(7);
    d.preshield.bucky.wood = 650; // edited -> its note goes
    expect(builtInValueNotes(d)).toHaveLength(6);
  });
});

describe('kVp fit tables', () => {
  it('match fitting_parameters.xlsx with the NCRP 147 corrections', () => {
    const d = defaultDataTables();
    const fx = expected();
    expect(d.kvpPrimary).toEqual(fx._kvpPrimary);
    expect(d.kvpSecondary).toEqual(fx._kvpSecondary);
    expect(d.kvpPrimary.find((k) => k.kvp === 95)!.fits.concrete!.gamma).toBe(0.4406); // spreadsheet typo 0.406
    expect(d.kvpPrimary.find((k) => k.kvp === 120)!.fits.lead).toEqual({ alpha: 2.246, beta: 8.95, gamma: 0.5873 });
  });
});

describe('report notes are filtered to what was used', () => {
  it('a mammography/DBT report gets no rad-room, neuro or glass-preshield notes', async () => {
    const { builtInValueNotes } = await import('../ncrp147');
    const d = defaultDataTables();
    const notes = builtInValueNotes(d, { distributions: new Set(['dbt']), materials: new Set(['gypsum']), preshielding: false });
    expect(notes).toEqual([]);
    const rad = builtInValueNotes(d, { distributions: new Set(['rad_all', 'rad_chest_bucky']), materials: new Set(['lead', 'glass']), preshielding: true });
    expect(rad.join('\n')).toMatch(/Kp¹ = chest bucky/);
    expect(rad.join('\n')).toMatch(/Plate-glass preshielding/);
    expect(rad.join('\n')).not.toMatch(/Neuroangiography/);
    expect(rad.join('\n')).not.toMatch(/Wood preshielding/); // wood not used
    const wood = builtInValueNotes(d, { distributions: new Set(['rad_floor_other']), materials: new Set(['wood']), preshielding: true });
    expect(wood.join('\n')).toMatch(/Wood preshielding \(cross-table\) 240 mm/);
  });
});
