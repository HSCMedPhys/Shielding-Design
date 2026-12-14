import { DBT_MIX_PRESETS, defaultDataTables, type DistributionId } from './ncrp147';
import { defaultBranding, loadSavedBranding } from './branding';
import { defaultNotes, loadSavedNotes } from './notes';
import { defaultDentalParams, type DentalUnit } from './dental';
import { HPA_UNKNOWN_SCANNER } from './cbct';
import { DEFAULT_XRAY_BUSIEST_HOUR_PERCENT } from './regs';
import { defaultDexaParams, type DexaBeam } from './dexa';
import { defaultPetParams, type PetPreset } from './pet';
import { defaultNmParams, NM_PRESETS, type NmPreset } from './nm';
import type { Barrier, BarrierLocation, Contribution, Project, RoomType, ScatterMapData, Source } from './types';

export const uid = () => Math.random().toString(36).slice(2, 10);

export const SOURCE_COLORS = ['#ea580c', '#0d9488', '#7c3aed', '#be123c', '#4d7c0f'];

export function newSource(name: string, distribution: DistributionId, index: number): Source {
  return { id: uid(), name, distribution, color: SOURCE_COLORS[index % SOURCE_COLORS.length], NOverride: null, points: [] };
}

export const ROOM_TYPES: { id: RoomType; label: string; short: string; phrase: string; title: string; description: string }[] = [
  {
    id: 'rad',
    label: 'Radiographic room',
    short: 'Radiographic',
    phrase: 'radiographic',
    title: 'Radiographic Room Shielding Design',
    description: 'Table and wall-bucky exams (Rad Room workload distributions).',
  },
  {
    id: 'chest',
    label: 'Dedicated chest room',
    short: 'Chest room',
    phrase: 'dedicated chest radiography',
    title: 'Dedicated Chest Room Shielding Design',
    description:
      'A chest unit with the beam always horizontal into a wall-mounted image receptor (NCRP 147 “Chest Room” workload distribution, Sec. 5.2): primary on the chest-receptor wall, secondary elsewhere.',
  },
  {
    id: 'fluoro',
    label: 'Fluoroscopy room',
    short: 'Fluoroscopy',
    phrase: 'fluoroscopy',
    title: 'Fluoroscopy Room Shielding Design',
    description:
      'Fluoroscopy tube only. NCRP 147 treats the primary beam as fully intercepted by the image receptor, so the fluoro tube contributes secondary radiation only.',
  },
  {
    id: 'rf',
    label: 'Rad/Fluoro (R&F) room',
    short: 'R&F',
    phrase: 'rad/fluoro (R&F)',
    title: 'Rad/Fluoro (R&F) Room Shielding Design',
    description:
      'Fluoroscopy tube (secondary only) plus an overhead rad tube (primary into the floor through the table bucky, plus secondary). Add a Wall bucky source if the room has one.',
  },
  {
    id: 'cardiac',
    label: 'Cardiac angiography (cath lab)',
    short: 'Cardiac angio',
    phrase: 'cardiac angiography',
    title: 'Cardiac Angiography Room Shielding Design',
    description:
      'Angiography C-arm with the NCRP 147 cardiac angiography workload (160 mA·min per patient). The primary beam is intercepted by the image receptor, so secondary radiation only, and much more of it than in fluoroscopy.',
  },
  {
    id: 'peripheral',
    label: 'Peripheral angiography / IR',
    short: 'Peripheral angio',
    phrase: 'peripheral angiography',
    title: 'Peripheral Angiography Room Shielding Design',
    description:
      'Angiography C-arm with the NCRP 147 peripheral angiography workload (64 mA·min per patient). Secondary radiation only, because the primary beam is intercepted by the image receptor.',
  },
  {
    id: 'neuro',
    label: 'Neuroangiography',
    short: 'Neuro angio',
    phrase: 'neuroangiography',
    title: 'Neuroangiography Room Shielding Design',
    description:
      'Angiography C-arm (often biplane) for neuro-interventional work. NCRP 147 gives no separate neuro data: its tables state that the peripheral angiography data also apply to neuroangiography (64 mA·min per patient). Secondary radiation only.',
  },
  {
    id: 'ct',
    label: 'CT room',
    short: 'CT',
    phrase: 'computed tomography (CT)',
    title: 'CT Room Shielding Design',
    description:
      'CT gantry, secondary radiation only. By default it uses the NCRP 147 CT method: scatter at 1 m from the dose-length product (DLP) of head and body procedures per week. Switch the source to “Manufacturer scatter map” to use the vendor’s isodose plots instead.',
  },
  {
    id: 'cbct',
    label: 'Dental / maxillofacial CBCT',
    short: 'CBCT',
    phrase: 'dental / maxillofacial cone-beam CT (CBCT)',
    title: 'Cone-Beam CT Room Shielding Design',
    description:
      'Cone-beam CT unit, secondary radiation only (the primary beam is intercepted by the detector). NCRP 145 and 147 predate dental CBCT, so this follows AAPM TG-261 and HPA-RPD-065: the vendor’s maximum scatter at 1 m per scan for each protocol × scans per week, inverse-squared to each barrier, with the NCRP 147 120 kVp CT secondary transmission fits. Without vendor data, HPA-RPD-065 suggests 40 µGy per scan at 120 kV. You can also digitize the vendor’s isodose plot with “Manufacturer scatter map”.',
  },
  {
    id: 'dexa',
    label: 'Bone densitometry (DXA / DEXA)',
    short: 'DXA',
    phrase: 'bone densitometry (DXA)',
    title: 'Bone Densitometry (DXA) Room Shielding Design',
    description:
      'Dual-energy x-ray absorptiometry unit, secondary radiation only (the pencil or fan beam from under the table is intercepted by the detector). NCRP 147 Sec. 5.7: weekly scatter at 1 m = the manufacturer’s scattered air-kerma rate at 1 m × beam-on time per week (exams × scan time). Fan beam up to 0.04 mGy/h, pencil beam about 0.002 mGy/h at 1 m. Scatter is so low that structural shielding is usually not required (NCRP 147 Sec. 2.2.9); the report shows how far below the design goal each barrier is. Transmission uses the asymptotic HVL at the unit’s highest kVp, as NCRP 147 recommends.',
  },
  {
    id: 'mammo',
    label: 'Mammography / DBT room',
    short: 'Mammo/DBT',
    phrase: 'mammography / breast tomosynthesis',
    title: 'Mammography / DBT Room Shielding Design',
    description:
      'Secondary radiation only (the primary beam is intercepted by the image receptor). The default source uses tomosynthesis (DBT) scatter data from Yang et al. (2016, 2017), which NCRP 147 predates. Switch the source to the NCRP 147 2D mammography distribution for 2D-only units. Barriers default to gypsum wallboard.',
  },
  {
    id: 'dental',
    label: 'Dental (intraoral / panoramic)',
    short: 'Dental',
    phrase: 'dental (intraoral / panoramic)',
    title: 'Dental X-Ray Shielding Design',
    description:
      'NCRP Report No. 145 exact method: each unit has its own kVp, waveform, workload (mA·min/week) and leakage rating. Intraoral units give primary radiation toward side (U 0.4) and back (U 0.2) walls, reduced by the patient and receptor (a_pt), plus scatter and leakage. Panoramic units are secondary only. Add one source per operatory or unit.',
  },
  {
    id: 'pet',
    label: 'PET / PET-CT facility',
    short: 'PET/CT',
    phrase: 'PET / PET-CT',
    title: 'PET / PET-CT Facility Shielding Design',
    description:
      'The injected patient is the source of 511 keV annihilation radiation, wherever they are: the uptake room(s), the scanner and any post-scan waiting area. AAPM TG-108 method: patient dose-rate constant 0.0947 µSv·m²/MBq·h for F-18 (0.148 × (1 − 0.36 body absorption)), decay during uptake and imaging, voiding before the scan, and the TG-108 511 keV transmission fits for lead, concrete and steel. Floors and ceilings usually need shielding too. Add the CT of a PET/CT as a CT source; its contribution is summed with its own fits.',
  },
  {
    id: 'nm',
    label: 'Nuclear medicine (SPECT, uptake, thyroid)',
    short: 'Nuc Med',
    phrase: 'nuclear medicine',
    title: 'Nuclear Medicine Shielding Design',
    description:
      'SPECT / gamma camera rooms, injection rooms, injected-patient waiting and uptake rooms, thyroid uptake rooms and radionuclide therapy rooms. The patient (or a syringe, vial or capsule) is the source, wherever it is. Each location uses its nuclide’s effective dose rate constant and lead, steel and concrete tenth-value layers from the CNSC Radionuclide Information Booklet (CNSC REGDOC-2.5.6 method), with decay before and during each stay as in AAPM TG-108. Monte Carlo transmission fits (Oumano et al. 2025) can be selected for Tc-99m, I-131 and Lu-177. Tc-99m, I-123, I-131, Tl-201, Ga-67, In-111 and Lu-177. Add PET (F-18 etc.) locations as PET sources; add the CT of a SPECT/CT as a CT source.',
  },
];

export const roomTypeInfo = (t: RoomType) => ROOM_TYPES.find((r) => r.id === t) ?? ROOM_TYPES[0];

export function newCtSource(index: number): Source {
  return {
    ...newSource('CT gantry', 'rad_all', index),
    method: 'ctDlp',
    ct: { headPerWeek: null, bodyPerWeek: null, dlpHead: null, dlpBody: null, contrast: true },
    maps: [],
    transmission: { basis: 'ctSecondary', kvp: 120 },
  };
}

export function newCbctSource(index: number, name = 'CBCT unit'): Source {
  return {
    ...newSource(name, 'rad_all', index),
    method: 'cbct',
    cbct: { protocols: [{ id: uid(), name: 'All scans', scansPerWeek: null, uGyPerScan: HPA_UNKNOWN_SCANNER.uGyPerScan }] },
    maps: [],
    transmission: { basis: 'ctSecondary', kvp: HPA_UNKNOWN_SCANNER.kvp },
  };
}

/** A bone densitometry (DXA) unit: scatter only (NCRP 147 Sec. 5.7). */
export function newDexaSource(index: number, beam: DexaBeam = 'fan', name = 'DXA unit'): Source {
  return { ...newSource(name, 'rad_all', index), method: 'dexa', dexa: defaultDexaParams(beam) };
}

const PET_NAMES: Record<PetPreset, string> = { uptake: 'Uptake room', scanner: 'PET scanner', post: 'Post-scan waiting', rb82: 'Rb-82 cardiac (scanner)' };

/** A nuclear medicine location: where a patient or unsealed source stays. */
export function newNmSource(preset: NmPreset, index: number, name?: string): Source {
  return { ...newSource(name ?? NM_PRESETS.find((x) => x.id === preset)!.name, 'rad_all', index), method: 'nm', nm: defaultNmParams(preset) };
}

/** A place an injected PET patient stays (AAPM TG-108). */
export function newPetSource(preset: PetPreset, index: number, name?: string): Source {
  return { ...newSource(name ?? PET_NAMES[preset], 'rad_all', index), method: 'pet', pet: defaultPetParams(preset) };
}

export function newDentalSource(unit: DentalUnit, index: number, name?: string): Source {
  return {
    ...newSource(name ?? (unit === 'pano' ? 'Panoramic unit' : 'Intraoral unit'), 'rad_all', index),
    method: 'dental',
    dental: defaultDentalParams(unit),
  };
}

export function newScatterMap(): ScatterMapData {
  return { view: 'plan', origin: null, axisEnd: null, valueUnit: 'µGy', perUnit: 'per scan', mirrorLR: false, mirrorFB: false, points: [] };
}

/** Dose unit for display: PET (TG-108) works in effective dose (mSv); NCRP 147 in air kerma (mGy). Numerically the same design goals. */
export const doseUnit = (p: Project): 'mSv' | 'mGy' => (p.sources.some((s) => s.method === 'pet' || s.method === 'nm') ? 'mSv' : 'mGy');

/** True when at least one source (or the no-source fallback) uses an NCRP 147 per-patient workload distribution. */
export function usesPatientWorkload(p: Project): boolean {
  return !p.sources.length || p.sources.some((s) => !s.method || s.method === 'ncrp' || s.method === 'pet' || s.method === 'nm');
}

/** Typical sources for each room type (NCRP 147 Sec. 4 / Table 4.5 workload distributions). */
export function defaultSources(roomType: RoomType = 'rad'): Source[] {
  switch (roomType) {
    case 'chest':
      return [newSource('Chest unit', 'chest_room', 0)];
    case 'dental':
      return [newDentalSource('intraoral', 0)];
    case 'fluoro':
      return [newSource('Fluoro tube', 'fluoro_rf', 0)];
    case 'rf':
      return [newSource('Fluoro tube', 'fluoro_rf', 0), newSource('Rad tube', 'rad_rf', 1)];
    case 'cardiac':
      return [newSource('C-arm', 'cardiac_angio', 0)];
    case 'peripheral':
      return [newSource('C-arm', 'periph_angio', 0)];
    case 'neuro':
      return [newSource('C-arm', 'neuro_angio', 0)];
    case 'ct':
      return [newCtSource(0)];
    case 'cbct':
      return [newCbctSource(0)];
    case 'dexa':
      return [newDexaSource(0)];
    case 'pet':
      return [newPetSource('uptake', 0), newPetSource('scanner', 1)];
    case 'nm':
      return [newNmSource('camera', 0)];
    case 'mammo':
      return [{ ...newSource('Mammo / DBT unit', 'dbt', 0), dbtMix: { ...DBT_MIX_PRESETS[0].mix } }];
    default:
      return [newSource('Table', 'rad_floor_other', 0), newSource('Wall bucky', 'rad_chest_bucky', 1)];
  }
}

export function newProject(): Project {
  return {
    version: 1,
    id: uid(),
    roomType: 'rad',
    info: {
      title: 'Radiographic Room Shielding Design',
      facility: '',
      address: '',
      room: '',
      client: '',
      preparedBy: '',
      credentials: '',
      date: new Date().toISOString().slice(0, 10),
      equipment: '',
      reportNumber: '',
    },
    displayUnit: 'ft-in',
    patientsPerWeek: null,
    workloadNote: '',
    xrayBusiestHourPercent: DEFAULT_XRAY_BUSIEST_HOUR_PERCENT,
    images: [],
    measurements: [],
    sources: defaultSources(),
    barriers: [],
    assumptions: '',
    data: defaultDataTables(),
    checklist: {},
    branding: loadSavedBranding() ?? defaultBranding(),
    constructionNotes: loadSavedNotes() ?? defaultNotes(),
  };
}

/**
 * Default amount added to the drawn distance (NCRP 147 Sec. 4.2):
 *  walls/doors/windows: line drawn on the barrier face, +0.3 m to the occupied point beyond it
 *  floor:   line drawn on the FLOOR OF THE ROOM BELOW; occupied point is 1.7 m above it  -> -1.7 m
 *  ceiling: line drawn on the FLOOR OF THE ROOM ABOVE; occupied point is 0.5 m above it  -> +0.5 m
 */
export function defaultOffsetM(loc: BarrierLocation): number {
  switch (loc) {
    case 'wall':
    case 'door':
    case 'window':
      return 0.3;
    case 'floor':
      return -1.7;
    case 'ceiling':
      return 0.5;
    default:
      return 0;
  }
}

export const OFFSET_PRESETS: { value: number; label: string }[] = [
  { value: 0.3, label: '+0.3 m (1 ft) beyond barrier' },
  { value: -1.7, label: '−1.7 m: line on floor of room below' },
  { value: 0.5, label: '+0.5 m: line on floor of room above' },
  { value: 0, label: 'Nothing (drawn to occupied point)' },
];

function dist(loc: BarrierLocation, auto: boolean): Contribution['distance'] {
  return auto
    ? { mode: 'auto', offsetM: defaultOffsetM(loc) }
    : { mode: 'measurement', measurementId: null, offsetM: defaultOffsetM(loc) };
}

export function newSecondary(loc: BarrierLocation, source: Source | null = null): Contribution {
  return {
    id: uid(),
    label: source
      ? source.method === 'pet'
        ? `511 keV – ${source.name}`
        : source.method === 'nm'
          ? `γ – ${source.name}`
          : `Secondary – ${source.name}`
      : 'Secondary (leakage + scatter)',
    kind: 'secondary',
    sourceId: source?.id ?? null,
    distribution: source?.distribution ?? 'rad_all',
    U: 1,
    preshield: 'none',
    scatter: loc === 'floor' || loc === 'ceiling' ? 'fwdBack' : 'side',
    distance: dist(loc, !!source),
  };
}

export type PrimaryPreset = 'chest' | 'floor' | 'crossTable' | 'wall3';

export function newPrimary(loc: BarrierLocation, preset: PrimaryPreset, source: Source | null = null): Contribution {
  if (source?.distribution === 'rad_rf' && preset === 'floor') {
    return {
      id: uid(),
      kind: 'primary',
      scatter: 'side',
      label: `Primary – R&F rad tube (floor) (${source.name})`,
      distribution: 'rad_rf',
      U: 1,
      preshield: 'bucky',
      sourceId: source.id,
      distance: dist(loc, true),
    };
  }
  const p = {
    chest: { label: 'Primary – chest bucky', distribution: 'rad_chest_bucky', U: 1, preshield: 'bucky' },
    floor: { label: 'Primary – table (floor)', distribution: 'rad_floor_other', U: 0.89, preshield: 'bucky' },
    crossTable: { label: 'Primary – cross-table lateral', distribution: 'rad_floor_other', U: 0.09, preshield: 'crossTable' },
    wall3: { label: 'Primary – other wall', distribution: 'rad_floor_other', U: 0.02, preshield: 'none' },
  }[preset] as Pick<Contribution, 'label' | 'distribution' | 'U' | 'preshield'>;
  return {
    id: uid(),
    kind: 'primary',
    scatter: 'side',
    ...p,
    label: source ? `${p.label} (${source.name})` : p.label,
    sourceId: source?.id ?? null,
    distance: dist(loc, !!source),
  };
}

/** Distributions that can supply each primary preset, in order of preference. */
const PRESET_DISTRIBUTIONS: Record<PrimaryPreset, DistributionId[]> = {
  chest: ['rad_chest_bucky', 'chest_room'],
  floor: ['rad_floor_other', 'rad_rf'],
  // NCRP 147 gives cross-table / other-wall use factors for the Rad Room distribution only
  crossTable: ['rad_floor_other'],
  wall3: ['rad_floor_other'],
};

/** Pick the source that matches a primary preset's distribution (e.g. chest bucky -> "Wall bucky"). */
export function sourceForPreset(sources: Source[], preset: PrimaryPreset): Source | null {
  for (const want of PRESET_DISTRIBUTIONS[preset]) {
    const s = sources.find((x) => x.distribution === want);
    if (s) return s;
  }
  return null;
}

export type BarrierTemplate =
  | 'dentalSide'
  | 'dentalBack'
  | 'secondaryWall'
  | 'chestWall'
  | 'crossTableWall'
  | 'floor'
  | 'ceiling'
  | 'door'
  | 'controlBooth';

export const BARRIER_TEMPLATES: { id: BarrierTemplate; label: string }[] = [
  { id: 'secondaryWall', label: 'Wall – secondary only' },
  { id: 'chestWall', label: 'Wall – behind wall bucky (primary + secondary)' },
  { id: 'crossTableWall', label: 'Wall – cross-table lateral (primary + secondary)' },
  { id: 'floor', label: 'Floor (room below)' },
  { id: 'ceiling', label: 'Ceiling (room above)' },
  { id: 'door', label: 'Door' },
  { id: 'controlBooth', label: 'Control booth barrier' },
];

/**
 * Build a barrier from a template. Secondary radiation is added from EVERY source
 * (e.g. table scatter + wall-bucky scatter), and primary from the source the beam
 * is aimed from; the engine sums all contributions when solving the thickness.
 */
/** Intraoral primary contribution (NCRP 145): U from Table F.2 (side 0.4, back 0.2). */
export function newDentalPrimary(loc: BarrierLocation, s: Source, U: number): Contribution {
  return {
    id: uid(),
    kind: 'primary',
    scatter: 'side',
    label: `Primary – ${s.name} (U ${U})`,
    distribution: 'rad_all',
    U,
    preshield: 'none',
    sourceId: s.id,
    distance: dist(loc, true),
  };
}

export const DENTAL_TEMPLATES: { id: BarrierTemplate; label: string }[] = [
  { id: 'dentalSide', label: 'Wall – beside the chair (intraoral primary U 0.4 + secondary)' },
  { id: 'dentalBack', label: 'Wall – behind the patient (intraoral primary U 0.2 + secondary)' },
  { id: 'secondaryWall', label: 'Wall – in front of the patient / secondary only' },
  { id: 'floor', label: 'Floor (room below) – secondary' },
  { id: 'ceiling', label: 'Ceiling (room above) – secondary' },
  { id: 'door', label: 'Door' },
];

const isDental = (s: Source) => s.method === 'dental';
const isPet = (s: Source) => s.method === 'pet' || s.method === 'nm';

export const PET_TEMPLATES: { id: BarrierTemplate; label: string }[] = [
  { id: 'secondaryWall', label: 'Wall' },
  { id: 'floor', label: 'Floor (room below)' },
  { id: 'ceiling', label: 'Ceiling (room above)' },
  { id: 'door', label: 'Door' },
  { id: 'controlBooth', label: 'Control room / console (controlled)' },
];

/** Barrier templates that make sense for the current sources (hide primary-wall templates nothing can feed). */
export function availableTemplates(sources: Source[]): { id: BarrierTemplate; label: string }[] {
  if (!sources.length) return BARRIER_TEMPLATES;
  if (sources.some(isPet) && sources.every((s) => isPet(s) || s.method === 'ctDlp' || s.method === 'map')) return PET_TEMPLATES;
  if (sources.every(isDental)) return DENTAL_TEMPLATES;
  if (sources.some(isDental)) return [...DENTAL_TEMPLATES.slice(0, 2), ...BARRIER_TEMPLATES];
  return BARRIER_TEMPLATES.filter((t) =>
    t.id === 'chestWall' ? !!sourceForPreset(sources, 'chest') : t.id === 'crossTableWall' ? !!sourceForPreset(sources, 'crossTable') : true,
  );
}

export function newBarrier(t: BarrierTemplate, index: number, sources: Source[] = []): Barrier {
  // mammography / DBT energies are low: typical construction (gypsum wallboard) is the natural material to solve for
  const breastOnly = sources.length > 0 && sources.every((s) => s.distribution === 'mammo' || s.distribution === 'dbt');
  const base = (loc: BarrierLocation, name: string, T: number, controlled: boolean): Barrier => ({
    id: uid(),
    name,
    location: loc,
    adjacentArea: '',
    controlled,
    T,
    material: breastOnly ? (loc === 'door' ? 'wood' : loc === 'floor' || loc === 'ceiling' ? 'concrete' : 'gypsum') : 'lead',
    existing: [],
    contributions: [],
    geometry: null,
    notes: '',
  });
  const secondaries = (loc: BarrierLocation) =>
    sources.length ? sources.map((s) => newSecondary(loc, s)) : [newSecondary(loc)];
  // with sources: only add a primary if a source can produce it (e.g. no floor primary in a fluoro-only room)
  const primary = (loc: BarrierLocation, preset: PrimaryPreset): Contribution[] => {
    if (!sources.length) return [newPrimary(loc, preset)];
    const s = sourceForPreset(sources, preset);
    return s ? [newPrimary(loc, preset, s)] : [];
  };

  /** intraoral primary toward this wall from every intraoral unit (NCRP 145 Table F.2) */
  const dentalPrimary = (loc: BarrierLocation, U: number): Contribution[] =>
    sources.filter((s) => isDental(s) && s.dental?.unit !== 'pano').map((s) => newDentalPrimary(loc, s, U));

  let b: Barrier;
  switch (t) {
    case 'dentalSide':
      b = base('wall', `Wall ${index} (side)`, 1, false);
      b.contributions = [...dentalPrimary('wall', 0.4), ...secondaries('wall')];
      break;
    case 'dentalBack':
      b = base('wall', `Wall ${index} (behind patient)`, 1, false);
      b.contributions = [...dentalPrimary('wall', 0.2), ...secondaries('wall')];
      break;
    case 'secondaryWall':
      b = base('wall', `Wall ${index}`, 1, false);
      b.contributions = secondaries('wall');
      break;
    case 'chestWall':
      b = base('wall', `Wall ${index} (wall bucky)`, 1, false);
      b.contributions = [...primary('wall', 'chest'), ...secondaries('wall')];
      {
        // NCRP 147 Sec. 5.3.3: scatter from the patient at the wall bucky only reaches the wall outside the
        // primary beam (inside it the image receptor blocks it) -> evaluate the two zones separately
        const chestSource = b.contributions.find((c) => c.kind === 'primary')?.sourceId;
        if (chestSource)
          b.contributions = b.contributions.map((c) =>
            c.kind === 'secondary' && c.sourceId === chestSource ? { ...c, outsidePrimary: true } : c,
          );
      }
      break;
    case 'crossTableWall':
      b = base('wall', `Wall ${index} (cross-table)`, 1, false);
      b.contributions = [...primary('wall', 'crossTable'), ...secondaries('wall')];
      break;
    case 'floor':
      b = base('floor', 'Floor', 1, false);
      b.contributions = [...primary('floor', 'floor'), ...secondaries('floor')];
      break;
    case 'ceiling':
      b = base('ceiling', 'Ceiling', 1, false);
      b.contributions = secondaries('ceiling');
      break;
    case 'door':
      b = base('door', `Door ${index}`, 1 / 8, false);
      b.contributions = secondaries('door');
      break;
    case 'controlBooth':
      b = base('wall', sources.some(isPet) ? 'Control room' : 'Control booth', 1, true);
      b.adjacentArea = sources.some((s) => s.method === 'pet') ? 'PET control room' : sources.some((s) => s.method === 'nm') ? 'Camera console / control' : 'X-ray control area';
      b.contributions = secondaries('wall');
      break;
  }
  return b;
}
