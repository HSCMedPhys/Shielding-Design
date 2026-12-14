// NCRP 147 shielding calculation engine (pure functions, no UI).
//
// Method (NCRP 147 Sec. 5 and Appendix A/C):
//   Unshielded air kerma per week at the occupied point from contribution i:
//     primary:   K_i = Kp1 * U * N / d^2
//     secondary: K_i = Ksec1 * N / d^2
//   Shielded kerma:  K_i(x) = K_i * B_i(x + x_pre,i + x_exist,i)
//     x_exist = existing layers as an equivalent thickness of the solved material (same material: its own
//     thickness; standard-weight equivalent for other concrete densities)
//   Requirement:     T * sum_i K_i(x) <= P
//   Archer transmission model:
//     B(x) = [ (1 + beta/alpha) * exp(alpha*gamma*x) - beta/alpha ]^(-1/gamma)
//   Inverse (single contribution):
//     x = 1/(alpha*gamma) * ln[ (B^-gamma + beta/alpha) / (1 + beta/alpha) ]
//   Nuclear medicine sources may instead use first/second tenth-value layers (CNSC REGDOC-2.5.6 Eq. 1):
//     B(x) = 10^(-x/TVL1) for x <= TVL1, else 0.1 * 10^(-(x - TVL1)/TVL2)
//
// When a barrier has more than one contribution, x is solved numerically so the
// SUM of all shielded contributions meets P/T (rather than adding thicknesses).

import { isTableFit, isTvlFit, type DataTables, type MaterialId, type TableFit, type TxFit } from './ncrp147';
import { defaultDentalParams, dentalAt1m, dentalFit } from './dental';
import { cbctWeeklyAt1m } from './cbct';
import { defaultPetData, defaultPetParams, HIGH_ENERGY_PET, HOURLY_LIMIT_MSV, petFit, petWeeklyAt1m } from './pet';
import { HOURLY_LIMIT_CITE, validPercent } from './regs';
import { defaultDexaParams, dexaFit, dexaWeeklyAt1m } from './dexa';
import { defaultNmParams, nmBasisLabel, nmFit, nmWeeklyAt1m } from './nm';
import { concreteScale, STD_CONCRETE_PCF, DBT_MIX_PRESETS, isSecondaryOnly, materialName, type DbtMix } from './ncrp147';
import type { Barrier, Contribution, Measurement, PlanImage, Project, Source } from './types';
import { autoDistance, storyDistance, storyHeight, type AutoDistance } from './geometry';
import { ctWeeklyAt1m } from './ct';
import { mapKermaAtDistance } from './scatterMap';

/** App default PET data, to spot projects saved with older constants. */
const PET_DEFAULTS = defaultPetData();

/** Table points with (0, 1) prepended, as [x, log10 B]. */
const tablePts = (f: TableFit) => [[0, 0], ...f.points.map(([x, B]) => [x, Math.log10(B)])] as [number, number][];

export function transmission(xMm: number, f: TxFit): number {
  if (xMm <= 0) return 1;
  if (isTableFit(f)) {
    const p = tablePts(f);
    let i = 1;
    while (i < p.length - 1 && xMm > p[i][0]) i++;
    const [x0, l0] = p[i - 1];
    const [x1, l1] = p[i];
    return Math.pow(10, l0 + ((l1 - l0) * (xMm - x0)) / (x1 - x0));
  }
  if (isTvlFit(f)) return xMm <= f.tvl1 ? Math.pow(10, -xMm / f.tvl1) : 0.1 * Math.pow(10, -(xMm - f.tvl1) / f.tvl2);
  const r = f.beta / f.alpha;
  return Math.pow((1 + r) * Math.exp(f.alpha * f.gamma * xMm) - r, -1 / f.gamma);
}

/**
 * A transmission model the engine can trust: finite numbers, B(0) = 1 and B falling with thickness. A blank cell in
 * Project › Data tables is stored as NaN (null once saved), and α = 0, γ = 0 or NaN would otherwise make B(x) NaN,
 * which the solver reads as "already below the goal" and reports as no shielding needed.
 */
export function validFit(f: TxFit | null | undefined): boolean {
  if (!f) return false;
  if (isTableFit(f)) {
    const p = tablePts(f);
    return p.length >= 3 && p.every(([x, l]) => Number.isFinite(x) && Number.isFinite(l)) && p.every((v, i) => i === 0 || (v[0] > p[i - 1][0] && v[1] < p[i - 1][1]));
  }
  if (isTvlFit(f)) return Number.isFinite(f.tvl1) && Number.isFinite(f.tvl2) && f.tvl1 > 0 && f.tvl2 > 0;
  const { alpha, beta, gamma } = f;
  return [alpha, beta, gamma].every((v) => typeof v === 'number' && Number.isFinite(v)) && alpha > 0 && gamma > 0 && 1 + beta / alpha > 0;
}

export function thicknessForTransmission(B: number, f: TxFit): number {
  if (B >= 1) return 0;
  if (B <= 0) return Infinity;
  if (isTableFit(f)) {
    const p = tablePts(f);
    const l = Math.log10(B);
    let i = 1;
    while (i < p.length - 1 && l < p[i][1]) i++;
    const [x0, l0] = p[i - 1];
    const [x1, l1] = p[i];
    return x0 + ((l - l0) * (x1 - x0)) / (l1 - l0);
  }
  if (isTvlFit(f)) return B >= 0.1 ? -f.tvl1 * Math.log10(B) : f.tvl1 + f.tvl2 * (-Math.log10(B) - 1);
  const r = f.beta / f.alpha;
  return (1 / (f.alpha * f.gamma)) * Math.log((Math.pow(B, -f.gamma) + r) / (1 + r));
}

// ---------------- geometry ----------------

export function pixelDistance(a: { x: number; y: number }, b: { x: number; y: number }) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** meters per image pixel, or null if image not calibrated */
export function metersPerPixel(img: PlanImage | undefined): number | null {
  if (!img?.scale) return null;
  const px = pixelDistance(img.scale.p1, img.scale.p2);
  if (px <= 0 || img.scale.lengthM <= 0) return null;
  return img.scale.lengthM / px;
}

export function measurementLengthM(m: Measurement, images: PlanImage[]): number | null {
  const mpp = metersPerPixel(images.find((i) => i.id === m.imageId));
  return mpp === null ? null : pixelDistance(m.p1, m.p2) * mpp;
}

// ---------------- barrier calc ----------------

export interface ContributionResult {
  /** the contribution with the source's distribution applied */
  contribution: Contribution;
  source: Source | null;
  /** automatic distance geometry, when distance.mode === 'auto' */
  auto: AutoDistance | null;
  /** how the unshielded kerma was obtained, for CT / scatter-map sources */
  basis?: string;
  warnings?: string[];
  ok: boolean;
  errors: string[];
  /** measured/entered distance before offset, m (story-height mode: h + H for floors, H − h for ceilings) */
  baseDistanceM: number | null;
  /** story-height mode: source height above this room's floor, m */
  sourceHeightM?: number | null;
  /** distance used in calc, m */
  distanceM: number | null;
  K1: number | null; // mGy/patient at 1 m
  U: number;
  N: number | null;
  /** unshielded air kerma per week at occupied point, mGy/wk */
  unshieldedKerma: number | null;
  fit: TxFit | null;
  preshieldMm: number; // in barrier material (0 if none or converted)
  /** transmission of preshielding applied as a multiplier (when not in barrier material) */
  preshieldFactor: number;
  /** existing layers as equivalent thickness of the barrier material (standard-weight for concrete), mm */
  existingMm: number;
  /** dental: the part of unshieldedKerma that is tube leakage, attenuated as e^(−αx) instead of the Archer curve */
  leakageKerma?: number;
  leakageAlpha?: number;
  /** shielded kerma (mGy/wk) at the solved thickness */
  shieldedKerma: number | null;
  /**
   * Unshielded dose in the worst single hour at the occupied point, mSv. PET / nuclear medicine: from the
   * patient model. X-ray: weekly air kerma × the busiest-hour share of the weekly workload (1 mGy taken as 1 mSv).
   */
  hourDose?: number;
}

export interface BarrierResult {
  barrier: Barrier;
  ok: boolean;
  errors: string[];
  warnings: string[];
  P: number;
  T: number;
  contributions: ContributionResult[];
  totalUnshielded: number | null; // mGy/wk
  /** overall transmission required, ignoring preshielding & existing: P/(T*Ktot) */
  requiredB: number | null;
  /** required added thickness of barrier.material, mm */
  requiredMm: number | null;
  recommendation: Recommendation | null;
  /** Concrete only: actual / standard-weight thickness ratio is 1 / this (ρ / 147 lb/ft³); 1 for other materials */
  densityScale: number;
  /** Set when the barrier is evaluated as two zones (NCRP 147 Sec. 5.3.3) */
  zones: { primaryMm: number; secondaryMm: number; governing: 'primary' | 'secondary' } | null;
  /**
   * Dose in the worst single hour (no occupancy factor), mSv, against 0.02 mSv in any one hour
   * (Fla. Admin. Code 64E-5.312(1)(c)) for uncontrolled areas. xray / nuclear say which kinds of source are included.
   */
  hour?: { unshielded: number; shielded: number; limit: number; xray: boolean; nuclear: boolean; xrayPercent: number | null } | null;
  /** Set when this barrier shares its occupied point with other barriers: P above is this barrier's share */
  shared?: SharedPointResult | null;
}

export interface Recommendation {
  mm: number;
  label: string;
}

type Transmission = NonNullable<Source['transmission']>;
export function sourceTransmission(source: Source): Transmission {
  return source.transmission ?? (source.method === 'ctDlp' || source.method === 'cbct' ? { basis: 'ctSecondary', kvp: 120 } : { basis: 'distribution', kvp: 120 });
}

/** CT secondary fits exist for lead and concrete only; other materials fall back to the primary-beam fit at the same kVp. */
export function ctSecondaryFallback(source: Source, material: MaterialId, data: DataTables): boolean {
  const t = sourceTransmission(source);
  return t.basis === 'ctSecondary' && !data.ctSecondary.find((r) => r.kvp === t.kvp)?.fits[material];
}

/** Transmission fit for a CT / scatter-map source (secondary only). */
export function sourceFit(source: Source, material: MaterialId, data: DataTables): TxFit | null {
  if (source.method === 'dental') return dentalFit(data, source.dental ?? defaultDentalParams('intraoral'), material).fit;
  if (source.method === 'pet') return petFit(data.pet, (source.pet ?? defaultPetParams()).nuclide, material).fit;
  if (source.method === 'dexa') return dexaFit(data.kvpPrimary, (source.dexa ?? defaultDexaParams()).kvp, material).fit;
  if (source.method === 'nm') return nmFit(data.nm, (source.nm ?? defaultNmParams()).nuclide, material).fit;
  const t = sourceTransmission(source);
  if (t.basis === 'distribution') return data.distributions[source.distribution]?.secondaryFit[material] ?? null;
  if (t.basis === 'ctSecondary') {
    const f = data.ctSecondary.find((r) => r.kvp === t.kvp)?.fits[material];
    if (f) return f;
    return data.kvpPrimary.find((r) => r.kvp === t.kvp)?.fits[material] ?? null;
  }
  const table = t.basis === 'kvpPrimary' ? data.kvpPrimary : data.kvpSecondary;
  return table.find((r) => r.kvp === t.kvp)?.fits[material] ?? null;
}

export function sourceFitLabel(source: Source, data: DataTables): string {
  if (source.method === 'dental') {
    const p = source.dental ?? defaultDentalParams('intraoral');
    return `NCRP 145 Table ${p.waveform === '1ph' ? 'F.4b (single-phase)' : 'F.4a (constant potential)'} fits at ${dentalFit(data, p, 'lead').kvp} kVp`;
  }
  if (source.method === 'pet') {
    const id = (source.pet ?? defaultPetParams()).nuclide;
    return HIGH_ENERGY_PET.has(id)
      ? `${data.pet.nuclides[id]?.name ?? id}: its own broad-beam first/second TVLs (CNSC RIB, REGDOC-2.5.6 Eq. 1), not the 511 keV data`
      : 'AAPM TG-108 Table V fits to 511 keV broad-beam Monte Carlo transmission (lead, concrete, iron)';
  }
  if (source.method === 'dexa') {
    const kvp = dexaFit(data.kvpPrimary, (source.dexa ?? defaultDexaParams()).kvp, 'lead').kvp;
    return `asymptotic (high-attenuation) HVL of the ${kvp} kVp primary-beam fit, B = e^(−αx) (NCRP 147 Sec. 5.7, Table A.1; wood, whose full curve already lies above that, uses the full fit)`;
  }
  if (source.method === 'nm') return `${data.nm.nuclides[(source.nm ?? defaultNmParams()).nuclide]?.name ?? ''}: ${nmBasisLabel(data.nm.basis)}`;
  const t = sourceTransmission(source);
  if (t.basis === 'distribution') return `${data.distributions[source.distribution].name} secondary fits`;
  if (t.basis === 'ctSecondary')
    return `${t.kvp} kVp CT scanner secondary fits (NCRP 147 Figs. A.2/A.3; lead and concrete — other materials use the ${t.kvp} kVp primary-beam fit)`;
  return `${t.kvp} kVp ${t.basis === 'kvpPrimary' ? 'primary-beam' : 'secondary'} fits`;
}

const usesSpecialMethod = (s: Source | null | undefined) =>
  !!s && (s.method === 'ctDlp' || s.method === 'map' || s.method === 'dental' || s.method === 'cbct' || s.method === 'dexa' || s.method === 'pet' || s.method === 'nm');

function contributionFit(c: Contribution, material: MaterialId, data: DataTables, source?: Source | null): TxFit | null {
  if (source && usesSpecialMethod(source)) return sourceFit(source, material, data);
  const d = data.distributions[c.distribution];
  const f = c.kind === 'primary' ? d.primaryFit[material] : d.secondaryFit[material];
  return f ?? null;
}

/**
 * Existing layers as an equivalent thickness of the barrier's solved material, added to the solved thickness
 * (as NCRP 147 does with preshielding: B(x + x_pre)). A layer of the same material adds its own thickness; another
 * material is converted to the thickness of solved material with the same transmission. Multiplying separate
 * transmissions instead would count the soft first millimetres of each layer twice and under-call the barrier.
 */
function existingEquivalentMm(
  c: Contribution,
  barrier: Barrier,
  data: DataTables,
  errors: string[],
  fit: TxFit | null,
  source?: Source | null,
  warnings?: string[],
): number {
  let mm = 0;
  for (const layer of barrier.existing) {
    if (!(layer.mm > 0)) continue;
    // NCRP fits are for standard-weight concrete: other densities scale by areal density
    const eff = layer.material === 'concrete' ? layer.mm * concreteScale(layer.densityPcf) : layer.mm;
    if (layer.material === barrier.material) {
      mm += eff;
      continue;
    }
    const layerFit = contributionFit(c, layer.material, data, source);
    if (!layerFit && source?.method === 'pet') {
      // TG-108 has 511 keV data for lead, concrete and iron only (high-energy nuclides: their own TVLs): no credit (conservative)
      warnings?.push(`No transmission data for ${materialName(layer.material).toLowerCase()} for this PET nuclide — the existing ${layer.mm} mm layer is not credited.`);
      continue;
    }
    if (!layerFit && source?.method === 'nm') {
      warnings?.push(`No transmission data for ${materialName(layer.material).toLowerCase()} for this nuclide — the existing ${layer.mm} mm layer is not credited.`);
      continue;
    }
    if (!layerFit) {
      errors.push(
        `No ${c.kind} fit parameters for ${materialName(layer.material)} (${data.distributions[c.distribution].name}) — needed for existing layer.`,
      );
      continue;
    }
    if (fit) mm += thicknessForTransmission(transmission(eff, layerFit), fit);
  }
  return mm;
}

/** Resolve the source (if any) and the effective workload distribution for a contribution. */
export function effectiveContribution(c: Contribution, project: Project): { c: Contribution; source: Source | null } {
  const source = c.sourceId ? (project.sources.find((s) => s.id === c.sourceId) ?? null) : null;
  return { c: source ? { ...c, distribution: source.distribution } : c, source };
}

export function computeContribution(
  c0: Contribution,
  barrier: Barrier,
  project: Project,
): ContributionResult {
  const data = project.data;
  const { c, source } = effectiveContribution(c0, project);
  if (source?.method === 'dental') return computeDental(c, source, barrier, project);
  if (source?.method === 'pet') return computePet(c, source, barrier, project);
  if (source?.method === 'nm') return computeNm(c, source, barrier, project);
  if (source && usesSpecialMethod(source)) return computeSpecial(c, source, barrier, project);
  const dist = data.distributions[c.distribution];
  const errors: string[] = [];
  if (c0.sourceId && !source) errors.push('The source for this contribution was deleted — choose another.');
  const N = source?.NOverride ?? project.patientsPerWeek;
  if (!(N && N > 0)) errors.push('Enter the number of patients per week (N).');

  let baseDistanceM: number | null = null;
  let auto: AutoDistance | null = null;
  if (c.distance.mode === 'auto') {
    const a = autoDistance(c, barrier, project);
    if ('error' in a) errors.push(a.error);
    else {
      auto = a;
      baseDistanceM = a.lengthM;
      if (a.lengthM === null) errors.push('The drawing with this barrier line has no scale set.');
    }
  } else if (c.distance.mode === 'measurement') {
    const m = project.measurements.find((mm) => mm.id === (c.distance as { measurementId: string | null }).measurementId);
    if (!m) errors.push('Select a measured distance.');
    else {
      baseDistanceM = measurementLengthM(m, project.images);
      if (baseDistanceM === null) errors.push(`Image for "${m.name}" has no scale set.`);
    }
  } else {
    baseDistanceM = c.distance.valueM;
    if (!(baseDistanceM && baseDistanceM > 0)) errors.push(storyHeight(barrier) !== null ? 'Enter the source height above the floor.' : 'Enter a distance.');
  }
  // story-height mode: a measured/typed value is the source height above this room's floor
  let sourceHeightM: number | null = auto?.sourceHeightM ?? null;
  if (c.distance.mode !== 'auto' && storyHeight(barrier) !== null && baseDistanceM !== null && baseDistanceM > 0) {
    sourceHeightM = baseDistanceM;
    const sd = storyDistance(barrier, baseDistanceM);
    if ('error' in sd) {
      errors.push(sd.error);
      baseDistanceM = null;
    } else baseDistanceM = sd.valueM;
  }
  const distanceM = baseDistanceM !== null ? baseDistanceM + (c.distance.offsetM || 0) : null;
  if (distanceM !== null && distanceM <= 0) errors.push('Distance must be greater than zero.');

  let K1: number | null;
  const U = c.kind === 'primary' ? c.U : 1;
  if (c.kind === 'primary') {
    K1 = dist.kp1;
    if (K1 === null)
      errors.push(
        isSecondaryOnly(c.distribution)
          ? `${dist.name} has no primary contribution: NCRP 147 treats its primary beam as intercepted by the image receptor. Change this to secondary.`
          : `${dist.name} has no primary Kp1 value — choose a primary workload distribution.`,
      );
    if (!(U > 0 && U <= 1)) errors.push('Use factor U must be between 0 and 1.');
  } else {
    K1 = c.scatter === 'side' ? dist.ksecSide : dist.ksecFwdBack;
    if (K1 === null) errors.push(`${dist.name} has no secondary K value entered.`);
  }
  let basis: string | undefined;
  if (c.distribution === 'dbt' && c.kind === 'secondary') {
    const d = data.dbt;
    if (barrier.location === 'floor') {
      K1 = d.floorPerPatient;
      basis = `DBT toward floor: K¹ = ${K1} mGy/patient at 1 m (Yang 2016) · N = ${N}`;
    } else if (barrier.location === 'ceiling') {
      K1 = d.ceilingPerPatient;
      basis = `DBT toward ceiling: K¹ = ${K1} mGy/patient at 1 m (Yang 2016) · N = ${N}`;
    } else {
      const mix = source?.dbtMix ?? DBT_MIX_PRESETS[0].mix;
      K1 = dbtPerPatient(mix, d.perView);
      basis = `DBT walls/doors: Σ views/patient × mGy/view (Yang 2017) = ${+K1.toPrecision(4)} mGy/patient at 1 m · N = ${N}`;
    }
  }

  const fit = contributionFit(c, barrier.material, data);
  if (!fit)
    errors.push(
      `No ${c.kind} fit parameters for ${materialName(barrier.material)} with ${dist.name}. Enter them in Project › Data tables (NCRP 147 Table ${c.kind === 'primary' ? 'A.1' : 'C.1'}).`,
    );

  let preshieldMm = 0;
  let preshieldFactor = 1;
  if (c.kind === 'primary' && c.preshield !== 'none') {
    const table = data.preshield[c.preshield];
    const inMat = table[barrier.material];
    if (inMat !== undefined) preshieldMm = inMat;
    else if (table.lead !== undefined) {
      const leadFit = contributionFit(c, 'lead', data);
      if (leadFit && fit) preshieldMm = thicknessForTransmission(transmission(table.lead, leadFit), fit);
      else if (!leadFit) errors.push('Cannot apply preshielding: no lead fit parameters.');
    }
  }

  const existingMm = existingEquivalentMm(c, barrier, data, errors, fit);

  const unshieldedKerma =
    K1 !== null && N && distanceM && distanceM > 0 ? (K1 * U * N) / (distanceM * distanceM) : null;

  return {
    contribution: c,
    source,
    auto,
    basis,
    ok: errors.length === 0,
    errors,
    baseDistanceM,
    sourceHeightM,
    distanceM,
    K1,
    U,
    N: N ?? null,
    unshieldedKerma,
    fit,
    preshieldMm,
    preshieldFactor,
    existingMm,
    shieldedKerma: null,
  };
}

function shieldedKermaAt(x: number, r: ContributionResult): number {
  const t = x + r.preshieldMm + r.existingMm;
  const leak = r.leakageKerma ?? 0;
  return (r.unshieldedKerma! - leak) * transmission(t, r.fit!) * r.preshieldFactor + (leak ? leak * Math.exp(-(r.leakageAlpha ?? 0) * t) : 0);
}

/** Scatter air kerma at 1 m per patient for a DBT exam mix (walls/doors). */
export function dbtPerPatient(mix: DbtMix, perView: DbtMix): number {
  return (Object.keys(perView) as (keyof DbtMix)[]).reduce((s, k) => s + (mix[k] ?? 0) * perView[k], 0);
}

/** Contribution from a CT (DLP method) or manufacturer-scatter-map source. Secondary radiation only. */
/** Distance for a contribution (auto from the drawing, a measured distance, or entered), plus the offset. */
function resolveDistance(c: Contribution, barrier: Barrier, project: Project, errors: string[], warnings: string[]) {
  let baseDistanceM: number | null = null;
  let auto: AutoDistance | null = null;
  if (c.distance.mode === 'auto') {
    const a = autoDistance(c, barrier, project);
    if ('error' in a) errors.push(a.error);
    else {
      auto = a;
      baseDistanceM = a.lengthM;
      if (a.lengthM === null) errors.push('The drawing with this barrier line has no scale set.');
      if (a.warnings) warnings.push(...a.warnings);
    }
  } else if (c.distance.mode === 'measurement') {
    const m = project.measurements.find((mm) => mm.id === (c.distance as { measurementId: string | null }).measurementId);
    if (!m) errors.push('Select a measured distance.');
    else {
      baseDistanceM = measurementLengthM(m, project.images);
      if (baseDistanceM === null) errors.push(`Image for "${m.name}" has no scale set.`);
    }
  } else {
    baseDistanceM = c.distance.valueM;
    if (!(baseDistanceM && baseDistanceM > 0)) errors.push(storyHeight(barrier) !== null ? 'Enter the source height above the floor.' : 'Enter a distance.');
  }
  // story-height mode: a measured/typed value is the source height above this room's floor
  let sourceHeightM: number | null = auto?.sourceHeightM ?? null;
  if (c.distance.mode !== 'auto' && storyHeight(barrier) !== null && baseDistanceM !== null && baseDistanceM > 0) {
    sourceHeightM = baseDistanceM;
    const sd = storyDistance(barrier, baseDistanceM);
    if ('error' in sd) {
      errors.push(sd.error);
      baseDistanceM = null;
    } else baseDistanceM = sd.valueM;
  }
  const distanceM = baseDistanceM !== null ? baseDistanceM + (c.distance.offsetM || 0) : null;
  return { baseDistanceM, auto: auto as AutoDistance | null, distanceM, sourceHeightM };
}

/**
 * Dental unit (NCRP 145 Appendix F). Primary: intraoral only, with the wall's use factor U and the patient /
 * receptor transmission a_pt. Secondary: scatter + leakage from the (1 − U) of the workload not aimed at this
 * barrier, where U is this barrier's primary use factor for the same unit (0 if none).
 */
function computeDental(c: Contribution, source: Source, barrier: Barrier, project: Project): ContributionResult {
  const data = project.data;
  const errors: string[] = [];
  const warnings: string[] = [];
  const p = source.dental ?? defaultDentalParams('intraoral');
  if (!(p.workload && p.workload > 0)) errors.push(`Enter the workload (mA·min per week) for ${source.name}.`);
  if (!(p.kvp >= 50 && p.kvp <= 150)) errors.push('Dental kVp must be between 50 and 150 (NCRP 145 Eqs. F.8/F.9).');
  if (c.kind === 'primary' && p.unit === 'pano')
    errors.push(`${source.name} is a panoramic unit: its beam is intercepted by the receptor, so it contributes secondary radiation only.`);
  const { baseDistanceM, auto, distanceM, sourceHeightM } = resolveDistance(c, barrier, project, errors, warnings);
  if (distanceM !== null && distanceM <= 0) errors.push('Distance must be greater than zero.');

  const U =
    c.kind === 'primary'
      ? c.U
      : (barrier.contributions.find((x) => x.kind === 'primary' && x.sourceId === source.id)?.U ?? 0);
  const k = dentalAt1m(p, U);
  const fitInfo = dentalFit(data, p, barrier.material);
  if (!fitInfo.fit) errors.push(`No NCRP 145 fit for ${materialName(barrier.material)} at ${p.kvp} kVp. Check Project › Data tables.`);
  else if (fitInfo.note) warnings.push(fitInfo.note);
  const fit = fitInfo.fit;
  const wf = p.waveform === '1ph' ? 'single-phase' : 'constant-potential / high-frequency';
  const d2 = distanceM && distanceM > 0 ? distanceM * distanceM : null;
  let unshieldedKerma: number | null = null;
  let leakageKerma = 0;
  let basis: string;
  if (c.kind === 'primary') {
    basis = `Dental primary (NCRP 145 Eq. F.11): K_W = ${k.kw.toFixed(3)} mGy/mA·min at ${p.kvp} kVp ${wf} × W ${p.workload ?? '—'} mA·min/wk × a_pt ${p.apt} × U ${U}`;
    if (d2) unshieldedKerma = k.primary / d2;
  } else {
    basis =
      `Dental secondary (NCRP 145 Eqs. F.12, F.15): (1 − U) = ${+(1 - U).toFixed(3)} of W ${p.workload ?? '—'} mA·min/wk; ` +
      `scatter ${+k.scatter.toPrecision(3)} + leakage ${+k.leakage.toPrecision(3)} mGy/wk at 1 m ` +
      `(${p.kvp} kVp ${wf}, ${p.fieldCm2} cm² at ${p.fieldDistM} m, ${p.scatterAngle}°, ${p.leakage === 'us' ? 'U.S. 0.876 mGy/h' : 'IEC 0.25 mGy/h'} leakage limit, ${p.leakageMa} mA)`;
    if (d2) {
      unshieldedKerma = (k.scatter + k.leakage) / d2;
      leakageKerma = k.leakage / d2;
    }
  }
  // leakage is attenuated exponentially with the high-attenuation HVL at the leakage kVp (Eq. F.15)
  const leakageAlpha = fit?.alpha ?? 0;
  const existingMm = existingEquivalentMm(c, barrier, data, errors, fit, source);
  return {
    contribution: c,
    source,
    auto,
    basis,
    warnings,
    ok: errors.length === 0,
    errors,
    baseDistanceM,
    sourceHeightM,
    distanceM,
    K1: null,
    U,
    N: null,
    unshieldedKerma: errors.length ? null : unshieldedKerma,
    fit,
    preshieldMm: 0,
    preshieldFactor: 1,
    existingMm,
    leakageKerma,
    leakageAlpha,
    shieldedKerma: null,
  };
}

/**
 * PET patient location (AAPM TG-108): weekly dose at 1 m from the patient (dose-rate constant with body absorption,
 * decay before arrival and during the stay, voiding), inverse-squared, with the 511 keV broad-beam fits.
 */
function computePet(c: Contribution, source: Source, barrier: Barrier, project: Project): ContributionResult {
  const data = project.data;
  const errors: string[] = [];
  const warnings: string[] = [];
  const N = source.NOverride ?? project.patientsPerWeek;
  const w = petWeeklyAt1m(source.pet, N, data.pet);
  errors.push(...w.errors);
  warnings.push(...w.warnings);
  // Projects saved before v0.3.6 keep TG-108's F-18 constants (their data tables are stored with the project)
  const q = source.pet ?? defaultPetParams();
  if (q.nuclide === 'F18' && q.patient && data.pet.patientConstantF18 < PET_DEFAULTS.patientConstantF18)
    warnings.push(
      `F-18 patient dose-rate constant is ${data.pet.patientConstantF18} µSv·m²/MBq·h (TG-108, from the superseded ANSI/ANS-6.1.1-1991 Γ 0.143). The current default is ${PET_DEFAULTS.patientConstantF18} (Γ 0.148, Wendt, AAPM 2020), which gives about ${Math.round((PET_DEFAULTS.patientConstantF18 / data.pet.patientConstantF18 - 1) * 100)}% more dose. Update it in Project › Data tables › PET unless you mean to reproduce TG-108.`,
    );
  const { baseDistanceM, auto, distanceM, sourceHeightM } = resolveDistance(c, barrier, project, errors, warnings);
  if (distanceM !== null && distanceM <= 0) errors.push('Distance must be greater than zero.');
  const info = petFit(data.pet, (source.pet ?? defaultPetParams()).nuclide, barrier.material);
  const fit = info.fit;
  if (!fit) errors.push(info.error!);
  const existingMm = existingEquivalentMm(c, barrier, data, errors, fit, source, warnings);
  const d2 = distanceM && distanceM > 0 ? distanceM * distanceM : null;
  return {
    contribution: c,
    source,
    auto,
    basis: `PET (AAPM TG-108): ${w.text}`,
    warnings,
    ok: errors.length === 0,
    errors,
    baseDistanceM,
    sourceHeightM,
    distanceM,
    K1: null,
    U: 1,
    N: N ?? null,
    unshieldedKerma: errors.length || !d2 ? null : w.doseAt1m / d2,
    fit,
    preshieldMm: 0,
    preshieldFactor: 1,
    existingMm,
    shieldedKerma: null,
    hourDose: d2 ? w.hourAt1m / d2 : undefined,
  };
}

/**
 * Nuclear medicine location: weekly dose at 1 m from the patient or source (Γ, activity, decay before arrival and
 * during the stay, excretion, self-attenuation), inverse-squared, with the nuclide's own transmission data.
 */
function computeNm(c: Contribution, source: Source, barrier: Barrier, project: Project): ContributionResult {
  const data = project.data;
  const errors: string[] = [];
  const warnings: string[] = [];
  const q = source.nm ?? defaultNmParams();
  const N = source.NOverride ?? project.patientsPerWeek;
  const w = nmWeeklyAt1m(q, N, data.nm);
  errors.push(...w.errors);
  warnings.push(...w.warnings);
  const { baseDistanceM, auto, distanceM, sourceHeightM } = resolveDistance(c, barrier, project, errors, warnings);
  if (distanceM !== null && distanceM <= 0) errors.push('Distance must be greater than zero.');
  const info = nmFit(data.nm, q.nuclide, barrier.material);
  const fit = info.fit;
  const name = data.nm.nuclides[q.nuclide]?.name ?? q.nuclide;
  if (!fit)
    errors.push(
      Object.keys(data.nm.nuclides[q.nuclide]?.layers ?? {}).length === 0
        ? `No ${name} transmission data yet: enter its TVL₁ / TVL₂ for ${materialName(barrier.material).toLowerCase()} in Project › Data tables › Nuclear medicine.`
        : `No ${name} transmission data for ${materialName(barrier.material).toLowerCase()} (lead, steel and concrete${data.nm.nuclides[q.nuclide]?.mc ? '; Monte Carlo also gypsum and glass' : ''}) — solve this barrier for one of those, and enter other layers as existing shielding.`,
    );
  if (info.note) warnings.push(info.note);
  const existingMm = existingEquivalentMm(c, barrier, data, errors, fit, source, warnings);
  const d2 = distanceM && distanceM > 0 ? distanceM * distanceM : null;
  return {
    contribution: c,
    source,
    auto,
    basis: `Nuclear medicine: ${w.text}`,
    warnings,
    ok: errors.length === 0,
    errors,
    baseDistanceM,
    sourceHeightM,
    distanceM,
    K1: null,
    U: 1,
    N: N ?? null,
    unshieldedKerma: errors.length || !d2 ? null : w.doseAt1m / d2,
    fit,
    preshieldMm: 0,
    preshieldFactor: 1,
    existingMm,
    shieldedKerma: null,
    hourDose: d2 ? w.hourAt1m / d2 : undefined,
  };
}

function computeSpecial(c: Contribution, source: Source, barrier: Barrier, project: Project): ContributionResult {
  const data = project.data;
  const errors: string[] = [];
  const warnings: string[] = [];
  const label = source.method === 'ctDlp' ? 'CT' : source.method === 'cbct' ? 'cone-beam CT' : source.method === 'dexa' ? 'bone densitometry (DXA)' : 'scatter-map';
  if (c.kind === 'primary') errors.push(`${source.name} is a ${label} source: it contributes secondary radiation only. Change this to secondary.`);
  for (const m of new Set([barrier.material, ...barrier.existing.filter((l) => l.mm > 0).map((l) => l.material)]))
    if (ctSecondaryFallback(source, m, data))
      warnings.push(`NCRP 147 gives CT secondary fits for lead and concrete only; ${materialName(m).toLowerCase()} uses the ${sourceTransmission(source).kvp} kVp primary-beam fit.`);

  let unshieldedKerma: number | null = null;
  let basis = '';
  const { baseDistanceM, auto, distanceM, sourceHeightM } = resolveDistance(c, barrier, project, errors, warnings);
  if (distanceM !== null && distanceM <= 0) errors.push('Distance must be greater than zero.');

  let K1: number | null = null;
  let N: number | null = null;
  if (source.method === 'ctDlp') {
    const w = ctWeeklyAt1m(source.ct, data.ct);
    errors.push(...w.errors);
    basis = `CT (NCRP 147 DLP method): ${w.text}`;
    N = w.scans || null;
    K1 = w.scans ? w.kermaAt1m / w.scans : null;
    if (!w.errors.length && distanceM && distanceM > 0) unshieldedKerma = w.kermaAt1m / (distanceM * distanceM);
  } else if (source.method === 'cbct') {
    const w = cbctWeeklyAt1m(source.cbct);
    errors.push(...w.errors);
    basis = `Cone-beam CT, vendor scatter at 1 m × scans/week (AAPM TG-261; HPA-RPD-065): ${w.text}`;
    N = w.scans || null;
    K1 = w.scans ? w.kermaAt1m / w.scans : null;
    if (!w.errors.length && distanceM && distanceM > 0) unshieldedKerma = w.kermaAt1m / (distanceM * distanceM);
    if (barrier.location === 'floor' || barrier.location === 'ceiling')
      warnings.push(
        'CBCT scatter per scan is the horizontal-plane maximum; out-of-plane (floor/ceiling) scatter is not well characterized (HPA-RPD-065 Sec. 2.1) — use the vendor’s elevation data where available, especially for units with a vertical scanning plane.',
      );
  } else if (source.method === 'dexa') {
    const w = dexaWeeklyAt1m(source.dexa);
    errors.push(...w.errors);
    basis = `Bone densitometry (NCRP 147 Sec. 5.7), scatter rate at 1 m × beam-on time: ${w.text}`;
    N = w.exams || null;
    K1 = w.exams ? w.kermaAt1m / w.exams : null;
    if (!w.errors.length && distanceM && distanceM > 0) unshieldedKerma = w.kermaAt1m / (distanceM * distanceM);
  } else if (auto?.mapKerma !== undefined) {
    unshieldedKerma = auto.mapKerma;
    basis = `Manufacturer scatter map: highest kerma along the barrier line`;
  } else if (distanceM && distanceM > 0 && c.distance.mode !== 'auto') {
    const e = mapKermaAtDistance(source, project, distanceM);
    if ('error' in e) errors.push(e.error);
    else {
      unshieldedKerma = e.kerma;
      warnings.push(...e.warnings);
      basis = 'Manufacturer scatter map maximum at the entered distance';
    }
  }

  const fit = sourceFit(source, barrier.material, data);
  if (!fit) errors.push(`No ${sourceFitLabel(source, data)} for ${materialName(barrier.material)}. Check Project › Data tables or the source's transmission setting.`);
  const existingMm = existingEquivalentMm(c, barrier, data, errors, fit, source);

  return {
    contribution: c,
    source,
    auto,
    basis,
    warnings,
    ok: errors.length === 0,
    errors,
    baseDistanceM,
    sourceHeightM,
    distanceM,
    K1,
    U: 1,
    N,
    unshieldedKerma: errors.length ? null : unshieldedKerma,
    fit,
    preshieldMm: 0,
    preshieldFactor: 1,
    existingMm,
    shieldedKerma: null,
  };
}

/** Solve for the smallest x (mm) with T * sum K_i(x) <= P. */
export function solveThickness(results: ContributionResult[], P: number, T: number): number {
  const target = P / T;
  const total = (x: number) => results.reduce((s, r) => s + shieldedKermaAt(x, r), 0);
  if (Number.isNaN(total(0)) || Number.isNaN(total(1))) return NaN;
  if (total(0) <= target) return 0;
  let hi = 1;
  while (total(hi) > target) {
    hi *= 2;
    if (hi > 1e5) return Infinity;
  }
  let lo = 0;
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    if (total(mid) > target) lo = mid;
    else hi = mid;
  }
  return hi;
}

/**
 * NCRP 147 Sec. 5.3.3: when some secondary radiation only reaches the barrier outside the primary beam
 * (scatter from the patient at the wall bucky is blocked by the image receptor inside the beam), the
 * primary-beam area and the rest of the barrier are separate locations:
 *   primary zone   = all primaries + secondaries not flagged outsidePrimary
 *   secondary zone = all secondaries
 * Returns null when the barrier has no primary or nothing is flagged.
 */
export function zoneSplit(results: ContributionResult[]): { primaryZone: ContributionResult[]; secondaryZone: ContributionResult[] } | null {
  const hasPrimary = results.some((r) => r.contribution.kind === 'primary');
  const flagged = results.some((r) => r.contribution.kind === 'secondary' && r.contribution.outsidePrimary);
  if (!hasPrimary || !flagged) return null;
  return {
    primaryZone: results.filter((r) => r.contribution.kind === 'primary' || !r.contribution.outsidePrimary),
    secondaryZone: results.filter((r) => r.contribution.kind === 'secondary'),
  };
}

/** Contributions of a barrier, computed and checked, before the thickness is solved. */
interface PreparedBarrier {
  barrier: Barrier;
  P: number;
  T: number;
  errors: string[];
  contributions: ContributionResult[];
  allOk: boolean;
  densityScale: number;
}

function prepareBarrier(barrier: Barrier, project: Project): PreparedBarrier {
  const P = barrier.controlled ? project.data.designGoals.controlled : project.data.designGoals.uncontrolled;
  const T = barrier.T;
  const errors: string[] = [];
  if (!(T > 0 && T <= 1)) errors.push('Occupancy factor T must be between 0 and 1.');
  if (!(typeof P === 'number' && Number.isFinite(P) && P > 0))
    errors.push(`The ${barrier.controlled ? 'controlled' : 'uncontrolled'}-area design goal P must be a number greater than zero (Project › Data tables).`);
  if (barrier.contributions.length === 0) errors.push('Add at least one primary or secondary contribution.');

  const contributions = barrier.contributions.map((c) => computeContribution(c, barrier, project));
  // Fail safe: a blank or impossible table value must stop the calculation, never read as "no shielding needed"
  for (const r of contributions) {
    if (!r.ok) continue;
    const bad = (msg: string) => {
      r.errors.push(msg);
      r.ok = false;
    };
    if (!validFit(r.fit))
      bad(`The transmission fit for ${materialName(barrier.material).toLowerCase()} is incomplete or invalid (α and γ must be greater than zero, 1 + β/α positive, TVLs positive). Check Project › Data tables.`);
    else if (!(Number.isFinite(r.unshieldedKerma) && r.unshieldedKerma! >= 0))
      bad('The unshielded kerma is not a valid number: check the K¹ / workload values in Project › Data tables and the source inputs.');
    else if (![r.preshieldMm, r.existingMm, r.preshieldFactor, r.leakageKerma ?? 0, r.leakageAlpha ?? 0].every(Number.isFinite))
      bad('An existing layer or preshielding could not be converted (a transmission fit for one of its materials is incomplete). Check Project › Data tables.');
  }
  const allOk = errors.length === 0 && contributions.every((r) => r.ok);
  return {
    barrier,
    P,
    T,
    errors,
    contributions,
    allOk,
    densityScale: barrier.material === 'concrete' ? concreteScale(barrier.concreteDensityPcf) : 1,
  };
}

/** Solve the (standard-weight) thickness of a prepared barrier for a design goal P, honouring NCRP 147 zones. */
function solvePrepared(pb: PreparedBarrier, P: number): { x: number; zones: { primaryMm: number; secondaryMm: number } | null } {
  const split = zoneSplit(pb.contributions);
  if (split) {
    const primaryMm = solveThickness(split.primaryZone, P, pb.T);
    const secondaryMm = solveThickness(split.secondaryZone, P, pb.T);
    return { x: Math.max(primaryMm, secondaryMm), zones: { primaryMm, secondaryMm } };
  }
  return { x: solveThickness(pb.contributions, P, pb.T), zones: null };
}

/** T × weekly dose at the occupied point behind x mm (standard-weight basis); the worse zone when zoned. */
function occupiedDoseAt(pb: PreparedBarrier, x: number): number {
  const sum = (rs: ContributionResult[]) => rs.reduce((s, r) => s + shieldedKermaAt(x, r), 0);
  const split = zoneSplit(pb.contributions);
  return pb.T * (split ? Math.max(sum(split.primaryZone), sum(split.secondaryZone)) : sum(pb.contributions));
}

const isNuclearResult = (r: ContributionResult) => r.source?.method === 'pet' || r.source?.method === 'nm';

/** Worst single hour (no occupancy factor), unshielded and behind x mm. Null when no source gives an hourly dose. */
function hourAt(contributions: ContributionResult[], x: number, pct: number | null | undefined) {
  const pctOk = validPercent(pct);
  const hourly = contributions
    .map((r) => ({ r, h: isNuclearResult(r) ? r.hourDose : pctOk ? r.unshieldedKerma! * (pct! / 100) : undefined }))
    .filter((e): e is { r: ContributionResult; h: number } => e.h !== undefined);
  if (!hourly.length) return null;
  const unshielded = hourly.reduce((s, e) => s + e.h, 0);
  const shielded = hourly.reduce((s, e) => s + e.h * (e.r.unshieldedKerma! > 0 ? shieldedKermaAt(x, e.r) / e.r.unshieldedKerma! : 1), 0);
  return { unshielded, shielded, nuclear: hourly.some((e) => isNuclearResult(e.r)), xray: hourly.some((e) => !isNuclearResult(e.r)) };
}

/**
 * Areal density per mm of each material, g/cm² per mm (ρ/10). Used only to share a point's design goal between its
 * barriers so that the total weight of shielding is least ("we shield by half-value layers but pay by the pound",
 * Wendt, AAPM 2020). Concrete is on the standard-weight basis the fits use.
 */
export const MATERIAL_AREAL_DENSITY: Record<MaterialId, number> = {
  lead: 1.135,
  steel: 0.787,
  concrete: 0.235,
  glass: 0.256,
  gypsum: 0.07,
  wood: 0.055,
};

export const sharedPointKey = (b: Barrier) => (b.sharedPoint ?? '').trim().toLowerCase();

export interface SharedPointMember {
  barrierId: string;
  name: string;
  /** design goal allotted to this barrier, same unit as P */
  P: number;
  /** T × weekly dose at the point through this barrier, unshielded and behind its required thickness */
  unshielded: number;
  shielded: number;
}

export interface SharedPointResult {
  label: string;
  /** the point's design goal, shared by the barriers */
  P: number;
  members: SharedPointMember[];
  /** combined T-weighted weekly dose at the point behind every barrier's required thickness */
  shielded: number;
  /** combined worst hour at the point behind the required thicknesses, mSv (null when no hourly data) */
  hourShielded: number | null;
  hourUnshielded: number | null;
}

interface SharedAllocation {
  error: string | null;
  result: SharedPointResult | null;
  /** allotted P by barrier id */
  P: Map<string, number>;
}

const allocationCache = new WeakMap<Project, Map<string, SharedAllocation>>();

/**
 * Several barriers between sources and the same occupied point (for example a corridor between two uptake rooms,
 * or an office beside a camera room and above a hot lab). The doses through all of them add at the point, so
 * together they must meet one design goal: Σ T_i·D_i(x_i) ≤ P (TG-108; Wendt, AAPM 2020, "dose budgeting").
 *
 * The goal is shared so that the total weight of shielding is least: at the optimum every barrier that gets
 * shielding has the same dose reduction per unit areal density, −dD_i/dx / ρ_i = λ. λ is found by bisection so that
 * the combined dose equals P, and each barrier is then solved for its share P_i (Σ P_i = P).
 */
function sharedAllocation(key: string, project: Project): SharedAllocation {
  let cache = allocationCache.get(project);
  if (!cache) allocationCache.set(project, (cache = new Map()));
  const hit = cache.get(key);
  if (hit) return hit;
  const members = project.barriers.filter((b) => sharedPointKey(b) === key);
  const label = members[0]?.sharedPoint?.trim() ?? key;
  const done = (a: SharedAllocation) => (cache!.set(key, a), a);
  const prepared = members.map((b) => prepareBarrier(b, project));
  const broken = prepared.filter((pb) => !pb.allOk);
  if (broken.length)
    return done({
      error: `Shared occupied point "${label}": ${broken.map((pb) => `"${pb.barrier.name}"`).join(', ')} ${broken.length > 1 ? 'have' : 'has'} errors, so the point's design goal cannot be shared yet.`,
      result: null,
      P: new Map(),
    });
  if (new Set(members.map((b) => b.controlled)).size > 1)
    return done({
      error: `Shared occupied point "${label}": its barriers must all be controlled or all uncontrolled (it is one place).`,
      result: null,
      P: new Map(),
    });
  // One place has one occupancy factor: with different T on its barriers, Σ T_i·D_i would not be the dose to anyone there
  if (new Set(members.map((b) => b.T)).size > 1)
    return done({
      error: `Shared occupied point "${label}": its barriers must all have the same occupancy factor T (it is one place; now ${members.map((b) => `"${b.name}" T = ${b.T}`).join(', ')}).`,
      result: null,
      P: new Map(),
    });
  const P = prepared[0].P;
  const g = prepared.map((pb) => (x: number) => occupiedDoseAt(pb, x));
  const rho = prepared.map((pb) => MATERIAL_AREAL_DENSITY[pb.barrier.material] ?? 1);
  const g0 = g.map((f) => f(0));
  const total0 = g0.reduce((s, v) => s + v, 0);
  let xs: number[];
  if (total0 <= P) xs = g0.map(() => 0);
  else {
    const h = 0.01;
    const marginal = (i: number, x: number) => (g[i](x) - g[i](x + h)) / (h * rho[i]);
    const xFor = (i: number, lam: number) => {
      if (marginal(i, 0) <= lam) return 0;
      let hi = 1;
      while (marginal(i, hi) > lam && hi < 1e5) hi *= 2;
      let lo = 0;
      for (let k = 0; k < 60; k++) {
        const mid = (lo + hi) / 2;
        if (marginal(i, mid) > lam) lo = mid;
        else hi = mid;
      }
      return hi;
    };
    const S = (lam: number) => g.reduce((s, f, i) => s + f(xFor(i, lam)), 0);
    let lamHi = Math.max(...g.map((_, i) => marginal(i, 0)));
    let lamLo = lamHi;
    for (let k = 0; k < 400 && S(lamLo) > P; k++) lamLo /= 10;
    for (let k = 0; k < 80; k++) {
      const mid = Math.sqrt(lamLo * lamHi);
      if (S(mid) > P) lamHi = mid;
      else lamLo = mid;
    }
    xs = g.map((_, i) => xFor(i, lamLo));
  }
  const gx = xs.map((x, i) => g[i](x));
  const S = gx.reduce((s, v) => s + v, 0);
  // Σ P_i = P exactly; each share is at least the dose at the optimum, so no barrier ends up thicker than it
  const shares = S > 0 ? gx.map((v) => (v * P) / S) : gx.map(() => P / gx.length);
  const pct = project.xrayBusiestHourPercent;
  let shielded = 0;
  let hourS: number | null = null;
  let hourU: number | null = null;
  const out: SharedPointMember[] = prepared.map((pb, i) => {
    const { x } = solvePrepared(pb, shares[i]);
    const d = occupiedDoseAt(pb, x);
    shielded += d;
    const hr = hourAt(pb.contributions, x, pct);
    if (hr) {
      hourS = (hourS ?? 0) + hr.shielded;
      hourU = (hourU ?? 0) + hr.unshielded;
    }
    return { barrierId: pb.barrier.id, name: pb.barrier.name, P: shares[i], unshielded: g0[i], shielded: d };
  });
  return done({
    error: null,
    result: { label, P, members: out, shielded, hourShielded: hourS, hourUnshielded: hourU },
    P: new Map(out.map((m) => [m.barrierId, m.P])),
  });
}

export function computeBarrier(barrier: Barrier, project: Project): BarrierResult {
  const pb = prepareBarrier(barrier, project);
  const { contributions, T, errors, densityScale } = pb;
  const warnings: string[] = [];
  let P = pb.P;
  const key = sharedPointKey(barrier);
  const grouped = key !== '' && project.barriers.filter((b) => sharedPointKey(b) === key).length > 1;
  let shared: SharedPointResult | null = null;
  if (grouped && pb.allOk) {
    const a = sharedAllocation(key, project);
    if (a.error) errors.push(a.error);
    else {
      shared = a.result;
      P = a.P.get(barrier.id) ?? P;
    }
  }
  const allOk = errors.length === 0 && contributions.every((r) => r.ok);

  const result: BarrierResult = {
    barrier,
    ok: allOk,
    errors,
    warnings,
    P,
    T,
    contributions,
    totalUnshielded: null,
    requiredB: null,
    requiredMm: null,
    recommendation: null,
    zones: null,
    densityScale,
    shared,
  };
  if (!allOk) return result;

  const totalUnshielded = contributions.reduce((s, r) => s + r.unshieldedKerma!, 0);
  result.totalUnshielded = totalUnshielded;
  result.requiredB = P / (T * totalUnshielded);
  const solved = solvePrepared(pb, P);
  const x = solved.x;
  if (solved.zones)
    result.zones = {
      primaryMm: solved.zones.primaryMm / densityScale,
      secondaryMm: solved.zones.secondaryMm / densityScale,
      governing: solved.zones.primaryMm >= solved.zones.secondaryMm ? 'primary' : 'secondary',
    };
  if (Number.isNaN(x)) {
    result.ok = false;
    errors.push('The calculation did not give a valid thickness — check the data tables and inputs for blank or impossible values.');
    return result;
  }
  // x is standard-weight concrete (the fits' basis); the barrier's actual concrete is thicker if lighter
  result.requiredMm = x / densityScale;
  for (const r of contributions) r.shieldedKerma = shieldedKermaAt(x, r);
  // Worst single hour, no occupancy factor (Fla. Admin. Code 64E-5.312(1)(c)), shielded like the week.
  // PET / nuclear medicine: every patient location at its worst hour at once (conservative).
  // X-ray: the busiest-hour share of each source's weekly workload, air kerma taken as dose (conservative).
  // A shared occupied point is checked with the hours through all of its barriers added.
  const pct = project.xrayBusiestHourPercent;
  const pctOk = validPercent(pct);
  if (contributions.some((r) => !isNuclearResult(r)) && !pctOk && !barrier.controlled)
    warnings.push(
      `X-ray 20 µSv-in-any-hour check (${HOURLY_LIMIT_CITE}) not done: enter the busiest hour as a percentage of the weekly workload (Barriers › Room workload).`,
    );
  const hr = hourAt(contributions, x, pct);
  if (hr) {
    result.hour = { unshielded: hr.unshielded, shielded: hr.shielded, limit: HOURLY_LIMIT_MSV, xray: hr.xray, nuclear: hr.nuclear, xrayPercent: hr.xray ? pct! : null };
    const pointHour = shared?.hourShielded ?? hr.shielded;
    if (!barrier.controlled && pointHour > HOURLY_LIMIT_MSV * (1 + 1e-9)) {
      const kind = hr.nuclear ? (contributions.some((r) => r.source?.method === 'nm') ? 'Nuclear medicine' : 'PET') : 'X-ray';
      const fix = hr.nuclear
        ? 'Add shielding or confirm the number of patients present at once.'
        : `Add shielding or confirm the busiest-hour workload (${pct}% of the week).`;
      warnings.push(
        `${kind}: ${+(pointHour * 1000).toPrecision(3)} µSv in the worst hour ${shared ? `at shared point "${shared.label}" (all its barriers) ` : ''}behind the required thickness exceeds 20 µSv in any one hour (${HOURLY_LIMIT_CITE}); occupancy does not reduce this limit. ${fix}`,
      );
    }
  }
  result.recommendation = recommend(result.requiredMm, barrier.material, barrier.concreteDensityPcf);

  for (const r of contributions) {
    for (const w of r.warnings ?? []) warnings.push(`"${r.contribution.label}": ${w}`);
    if (r.distanceM !== null && r.distanceM < 0.5)
      warnings.push(`"${r.contribution.label || 'contribution'}" distance is under 0.5 m — check the measurement.`);
    if (r.auto?.fallback)
      warnings.push(
        `"${r.contribution.label}": ${r.contribution.kind === 'primary' ? 'no tube (focal spot) point placed — measured from the patient point' : 'no patient point placed — measured from the tube point'}.`,
      );
  }
  if (contributions.some((r) => r.contribution.kind === 'primary' && r.contribution.distribution === 'rad_all'))
    warnings.push('Primary beam uses Rad Room (all barriers). Its Kp¹ is a derived sum, not an NCRP 147 tabulated value; normally use chest bucky or floor/other barriers for primary.');
  if (!project.data.verification.verified)
    warnings.push('NCRP 147 data tables have not been marked as verified.');
  return result;
}

// ---------------- recommendations ----------------

/**
 * Lead is specified by areal density in whole lb/ft², rounded up. Trade convention: 1 lb/ft² = 1/64" nominal
 * (4 lb = 1/16" = 1.59 mm). The smallest size recommended is 2 lb/ft² (1/32"), the lightest used in lead-lined construction.
 */
/** NCRP 147: a nominal 5/8" (15.9 mm) gypsum wallboard sheet is credited at its 14 mm minimum thickness. */
export const GYPSUM_SHEET_CREDIT_MM = 14;
export const LEAD_MM_PER_LB = 25.4 / 64;
const MIN_LEAD_LB = 2;

function fracLabel(n: number, den: number): string {
  const whole = Math.floor(n / den);
  let rem = n % den;
  let d = den;
  while (rem && rem % 2 === 0) {
    rem /= 2;
    d /= 2;
  }
  if (!rem) return `${whole}"`;
  return whole ? `${whole}-${rem}/${d}"` : `${rem}/${d}"`;
}

export function recommend(mm: number, material: MaterialId, concreteDensityPcf?: number | null): Recommendation {
  if (!isFinite(mm)) return { mm, label: 'Not achievable — review inputs' };
  if (mm <= 0) return { mm: 0, label: 'No additional shielding required' };
  const name =
    material === 'concrete' && concreteDensityPcf && concreteDensityPcf !== STD_CONCRETE_PCF
      ? `Concrete (${concreteDensityPcf} lb/ft³)`
      : materialName(material);
  const roundUp = (stepIn: number, den: number) => {
    const n = Math.ceil(mm / 25.4 / stepIn - 1e-9);
    const recMm = n * stepIn * 25.4;
    return { mm: recMm, label: `${fracLabel(n * stepIn * den, den)} ${name.toLowerCase()} (${recMm.toFixed(1)} mm)` };
  };
  switch (material) {
    case 'lead': {
      const lb = Math.max(MIN_LEAD_LB, Math.ceil(mm / LEAD_MM_PER_LB - 1e-9));
      const recMm = lb * LEAD_MM_PER_LB;
      return { mm: recMm, label: `${lb} lb/ft² lead (${fracLabel(lb, 64)}, ${recMm.toFixed(2)} mm)` };
    }
    case 'concrete':
      return roundUp(1 / 2, 2);
    case 'gypsum': {
      const n = Math.ceil(mm / GYPSUM_SHEET_CREDIT_MM - 1e-9);
      return {
        mm: n * GYPSUM_SHEET_CREDIT_MM,
        label: `${n} layer${n > 1 ? 's' : ''} of 5/8" gypsum wallboard (${n * GYPSUM_SHEET_CREDIT_MM} mm credited, ${GYPSUM_SHEET_CREDIT_MM} mm per sheet)`,
      };
    }
    case 'steel':
      return roundUp(1 / 16, 16);
    case 'glass':
      return roundUp(1 / 8, 8);
    case 'wood':
      return roundUp(1 / 4, 4);
  }
}
