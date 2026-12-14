import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { computeBarrier, validFit } from '../calc';
import Report from '../components/Report';
import { defaultSources, newBarrier, newProject, uid } from '../project';
import type { Barrier, Project } from '../types';

// A blank or impossible value in Project › Data tables must stop the calculation with an error. Before v0.3.3 a cleared
// γ cell (stored as NaN, saved as null) made B(x) NaN, which the solver read as "goal met" and the report showed as
// 1/32" lead with no error.
function cardiac(p: Project): Barrier {
  p.sources = [];
  p.patientsPerWeek = 25;
  const b: Barrier = {
    id: uid(), name: 'b', location: 'wall', adjacentArea: '', controlled: false, T: 1, material: 'lead', existing: [],
    contributions: [{ id: uid(), label: 's', kind: 'secondary', sourceId: null, distribution: 'cardiac_angio', U: 1, preshield: 'none', scatter: 'side', distance: { mode: 'manual', valueM: 2, offsetM: 0.3 } }],
    geometry: null, notes: '',
  };
  p.barriers = [b];
  return b;
}
const run = (edit: (p: Project) => void) => {
  const p = newProject();
  const b = cardiac(p);
  edit(p);
  const r = computeBarrier(b, p);
  return { r, errors: r.errors.concat(r.contributions.flatMap((c) => c.errors)).join(' ') };
};

describe('fail-safe on bad data-table values', () => {
  it('baseline solves', () => expect(run(() => {}).r.requiredMm!).toBeGreaterThan(1));
  it.each([
    ['γ cleared (NaN)', { alpha: 2.354, beta: 14.94, gamma: NaN }],
    ['γ = 0', { alpha: 2.354, beta: 14.94, gamma: 0 }],
    ['α = 0', { alpha: 0, beta: 14.94, gamma: 0.7481 }],
    ['saved blank (null)', { alpha: 2.354, beta: 14.94, gamma: null as unknown as number }],
    ['1 + β/α ≤ 0', { alpha: 1, beta: -2, gamma: 0.7 }],
  ])('%s → error, no thickness', (_n, fit) => {
    const { r, errors } = run((p) => (p.data.distributions.cardiac_angio.secondaryFit.lead = fit));
    expect(r.ok).toBe(false);
    expect(r.requiredMm).toBeNull();
    expect(errors).toMatch(/fit .*invalid/);
  });
  it('NaN or negative K¹ → error', () => {
    expect(run((p) => (p.data.distributions.cardiac_angio.ksecSide = NaN)).r.ok).toBe(false);
    expect(run((p) => (p.data.distributions.cardiac_angio.ksecSide = -1)).r.ok).toBe(false);
  });
  it('design goal P of zero, negative or blank → error', () => {
    for (const v of [0, -0.02, null as unknown as number]) {
      const { r, errors } = run((p) => (p.data.designGoals.uncontrolled = v));
      expect(r.ok).toBe(false);
      expect(errors).toMatch(/design goal P/);
    }
  });
  it('an existing layer whose material fit is broken is an error, not silently credited', () => {
    const { r } = run((p) => {
      p.barriers[0].existing = [{ id: 'x', material: 'concrete', mm: 100, note: '' }];
      p.data.distributions.cardiac_angio.secondaryFit.concrete = { alpha: 0.0371, beta: 0.1067, gamma: NaN };
    });
    expect(r.ok).toBe(false);
  });
  it('validFit accepts every built-in fit', () => {
    const d = newProject().data;
    for (const dist of Object.values(d.distributions))
      for (const f of [...Object.values(dist.primaryFit), ...Object.values(dist.secondaryFit)]) expect(validFit(f)).toBe(true);
    for (const row of [...d.kvpPrimary, ...d.kvpSecondary, ...d.ctSecondary, ...d.dental.fitsCP, ...d.dental.fits1ph])
      for (const f of Object.values(row.fits)) expect(validFit(f)).toBe(true);
    for (const f of Object.values(d.pet.fits)) expect(validFit(f)).toBe(true);
    for (const n of Object.values(d.nm.nuclides)) {
      for (const f of Object.values(n.mc ?? {})) expect(validFit(f)).toBe(true);
      for (const l of Object.values(n.layers)) expect(validFit({ tvl1: l.tvl1, tvl2: l.tvl2 })).toBe(true);
    }
  });
});

describe('nuclear-medicine-only report wording', () => {
  it('names the TG-108 / CNSC methods and effective-dose goals, not NCRP 147 air kerma or an "x-ray room"', () => {
    const p = newProject();
    p.roomType = 'nm';
    p.patientsPerWeek = 30;
    p.sources = defaultSources('nm');
    const b = newBarrier('secondaryWall', 0, p.sources);
    for (const c of b.contributions) c.distance = { mode: 'manual', valueM: 3, offsetM: 0.3 };
    p.barriers = [b];
    const txt = renderToStaticMarkup(<Report project={p} onClose={() => {}} />).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(txt).not.toMatch(/x-ray room/);
    expect(txt).toMatch(/nuclear medicine facility/);
    expect(txt).toMatch(/CNSC Radionuclide Information Booklet/);
    expect(txt).toMatch(/design goals \(effective dose/);
    expect(txt).not.toMatch(/design goals \(air kerma\)/);
    expect(txt).toMatch(/REGDOC-2\.5\.6, Design of Rooms/);
  });
});
