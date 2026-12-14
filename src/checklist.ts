// Shielding design checklist: a guided walk-through of an NCRP 147 design in this app.
// Items are either AUTOMATIC (verified from the project data) or MANUAL (professional
// judgment the designer confirms). Automatic items that can't pass may be marked N/A
// or, for warnings, accepted with a note.

import { computeBarrier, type BarrierResult } from './calc';
import { contributionOrigin, storyHeight } from './geometry';
import { defaultOffsetM, usesPatientWorkload } from './project';
import { isSecondaryOnly } from './ncrp147';
import { HIGH_ENERGY_PET, petFit } from './pet';
import { dexaWeeklyAt1m } from './dexa';
import type { Project } from './types';

export type CheckStatus = 'pass' | 'warn' | 'fail';

export interface AutoResult {
  status: CheckStatus;
  detail?: string;
}

export type GoTarget =
  | { tab: 'distances' | 'sources' | 'barriers' | 'project' }
  | { tab: 'barriers'; barrierId: string };

export interface CheckItem {
  id: string;
  section: string;
  title: string;
  help: string;
  /** automatic check; omitted for manual items */
  auto?: (ctx: CheckContext) => AutoResult;
  /** item may be marked not applicable */
  allowNA?: boolean;
  /** item only shown when this returns true */
  when?: (ctx: CheckContext) => boolean;
  go?: (ctx: CheckContext) => GoTarget | null;
}

export interface CheckContext {
  p: Project;
  results: BarrierResult[];
}

export interface CheckState {
  checked: boolean;
  na: boolean;
  note: string;
}

export type ItemOutcome = 'done' | 'na' | 'accepted' | 'open' | 'warn' | 'fail';

const pass = (detail?: string): AutoResult => ({ status: 'pass', detail });
const warn = (detail: string): AutoResult => ({ status: 'warn', detail });
const fail = (detail: string): AutoResult => ({ status: 'fail', detail });
const names = (xs: string[], max = 4) => (xs.length > max ? `${xs.slice(0, max).join(', ')} +${xs.length - max} more` : xs.join(', '));

const firstBarrier = (ctx: CheckContext, pred: (r: BarrierResult) => boolean): GoTarget => {
  const r = ctx.results.find(pred);
  return r ? { tab: 'barriers', barrierId: r.barrier.id } : { tab: 'barriers' };
};

export const CHECK_ITEMS: CheckItem[] = [
  // ---------------- 1. Project setup ----------------
  {
    id: 'info',
    section: '1. Project setup',
    title: 'Project information complete',
    help: 'Facility, room, client, preparer and credentials appear on the report cover.',
    auto: ({ p }) => {
      const missing = (
        [
          ['facility', 'Facility'],
          ['room', 'Room'],
          ['client', 'Client'],
          ['preparedBy', 'Prepared by'],
          ['credentials', 'Credentials'],
        ] as const
      )
        .filter(([k]) => !p.info[k].trim())
        .map(([, l]) => l);
      return missing.length ? fail(`Missing: ${missing.join(', ')}`) : pass();
    },
    go: () => ({ tab: 'project' }),
  },
  {
    id: 'equipment',
    section: '1. Project setup',
    title: 'X-ray equipment identified',
    help: 'Record the make/model and maximum kVp. NCRP 147 workload distributions assume typical radiographic use; confirm the room matches (e.g. not a dedicated chest room).',
    auto: ({ p }) => (p.info.equipment.trim() ? pass() : fail('Equipment not entered')),
    go: () => ({ tab: 'project' }),
  },
  {
    id: 'scope',
    section: '1. Project setup',
    title: 'Room type set correctly',
    help: 'Set on the Sources tab: radiographic, dedicated chest, fluoroscopy, R&F, cardiac / peripheral / neuro angiography, CT, dental / maxillofacial CBCT, bone densitometry (DXA), mammography/DBT, dental (NCRP 145), PET / PET-CT or nuclear medicine. Mobile and OR C-arm use is not covered.',
    go: () => ({ tab: 'sources' }),
  },

  // ---------------- 2. Drawings ----------------
  {
    id: 'plan',
    section: '2. Drawings & scale',
    title: 'Floor plan added',
    help: 'Add a floor plan showing the x-ray room and every adjacent space.',
    auto: ({ p }) => (p.images.some((i) => i.kind === 'plan') ? pass() : p.images.length ? warn('No drawing is marked “Floor plan”') : fail('No drawings added')),
    go: () => ({ tab: 'distances' }),
  },
  {
    id: 'scaled',
    section: '2. Drawings & scale',
    title: 'Every drawing has its scale set',
    help: 'Use Set scale (C) on a long, known dimension. A longer reference line gives a more accurate scale.',
    auto: ({ p }) => {
      if (!p.images.length) return fail('No drawings added');
      const un = p.images.filter((i) => !i.scale).map((i) => i.name);
      return un.length ? fail(`Not scaled: ${names(un)}`) : pass(`${p.images.length} drawing(s) scaled`);
    },
    go: () => ({ tab: 'distances' }),
  },
  {
    id: 'scaleCheck',
    section: '2. Drawings & scale',
    title: 'Scale checked against a second known dimension',
    help: 'Measure a different known dimension (a door width, room length, column grid) and confirm it reads correctly. Drawings marked “not to scale”, or resized PDFs and screenshots, are a common source of error.',
  },
  {
    id: 'elevation',
    section: '2. Drawings & scale',
    title: 'Elevation/section available for floor & ceiling',
    help: 'Floor and ceiling distances need vertical dimensions: floor-to-floor height, source height and slab thickness. Add an elevation/section, or enter the floor-to-floor height on each floor/ceiling barrier and type the source height above the floor, and record the basis in the notes.',
    allowNA: true,
    when: ({ p }) => p.barriers.some((b) => b.location === 'floor' || b.location === 'ceiling'),
    auto: ({ p }) =>
      p.images.some((i) => i.kind === 'elevation' || i.kind === 'section')
        ? pass()
        : p.barriers.filter((b) => b.location === 'floor' || b.location === 'ceiling').every((b) => storyHeight(b) !== null)
          ? pass('Floor-to-floor heights entered on every floor/ceiling barrier')
          : warn('No drawing is marked Elevation or Section'),
    go: () => ({ tab: 'distances' }),
  },

  // ---------------- 3. Workload & sources ----------------
  {
    id: 'N',
    section: '3. Workload & sources',
    title: 'Patients per week (N) entered',
    help: 'Use the facility’s expected workload, including growth. NCRP 147 survey averages are a fallback, not a substitute for facility data.',
    when: ({ p }) => usesPatientWorkload(p),
    auto: ({ p }) => (p.patientsPerWeek && p.patientsPerWeek > 0 ? pass(`N = ${p.patientsPerWeek}`) : fail('N not entered')),
    go: () => ({ tab: 'barriers' }),
  },
  {
    id: 'ctWorkload',
    section: '3. Workload & sources',
    title: 'CT workload and DLPs from the facility’s protocols',
    help: 'Enter head and body procedures per week (with growth) and, where possible, the DLPs of the facility’s own protocols rather than the defaults. Decide whether contrast-enhanced repeats apply. Check the κ, body factor, contrast factor and default DLPs (Project › Data tables) against NCRP 147 Sec. 5.6.',
    when: ({ p }) => p.sources.some((s) => s.method === 'ctDlp'),
    auto: ({ p }) => {
      const bad = p.sources.filter((s) => s.method === 'ctDlp' && !((s.ct?.headPerWeek ?? 0) > 0 || (s.ct?.bodyPerWeek ?? 0) > 0)).map((s) => s.name);
      return bad.length ? fail(`No procedures/week: ${names(bad)}`) : pass();
    },
    go: () => ({ tab: 'sources' }),
  },
  {
    id: 'mapSetup',
    section: '3. Workload & sources',
    title: 'Manufacturer scatter maps digitized and assigned',
    help: 'For each vendor plot: set its scale from the plot’s own scale bar or grid, mark the isocenter and table axis, and click points on several contours all the way around (more points where the pattern changes). Assign maps to the source with weekly workload in the map’s units (per scan, per mAs…). Use a plan map for walls and an elevation map for floor/ceiling; without one, the plan map’s maximum is applied (conservative).',
    when: ({ p }) => p.sources.some((s) => s.method === 'map') || p.images.some((i) => i.kind === 'scatter'),
    auto: ({ p }) => {
      const problems: string[] = [];
      for (const s of p.sources.filter((x) => x.method === 'map')) {
        if (!(s.maps ?? []).length) problems.push(`${s.name}: no map assigned`);
        for (const m of s.maps ?? []) {
          const img = p.images.find((i) => i.id === m.imageId);
          if (!img) problems.push(`${s.name}: missing map`);
          else if (!img.scale || !img.scatter?.origin || (img.scatter?.points.length ?? 0) < 3) problems.push(`${img.name}: setup incomplete`);
          if (!(m.perWeek && m.perWeek > 0)) problems.push(`${s.name}: workload per week missing`);
        }
      }
      return problems.length ? fail(names(problems)) : pass();
    },
    go: () => ({ tab: 'sources' }),
  },
  {
    id: 'mapTechnique',
    section: '3. Workload & sources',
    title: 'Scatter-map technique matches clinical use',
    help: 'Vendor plots are measured at one technique (kVp, mAs, collimation, phantom) and one C-arm angulation. Scale the weekly workload so it represents the clinical technique mix. Confirm the map orientation (table axis, left/right) matches the room. Check that the chosen transmission data (kVp) are appropriate.',
    when: ({ p }) => p.sources.some((s) => s.method === 'map'),
    go: () => ({ tab: 'sources' }),
  },
  {
    id: 'Nbasis',
    section: '3. Workload & sources',
    title: 'Basis of the workload documented',
    help: 'Record where the workload came from (facility estimate, billing/RIS data, growth allowance). It is printed in the report assumptions.',
    auto: ({ p }) => (p.workloadNote.trim() ? pass() : fail('Basis of workload is blank')),
    go: () => ({ tab: 'barriers' }),
  },
  {
    id: 'fluoroWorkload',
    section: '3. Workload & sources',
    title: 'Fluoroscopy workload is typical of NCRP 147 R&F use',
    help: 'The “Fluoroscopy tube (R&F room)” distribution assumes about 13 mA·min per patient (typical GI/GU fluoroscopy). For long-fluoro-time work (interventional, pain management, pediatric, ERCP with long runs), consider whether this underestimates the workload. Increase N or note the basis. Consider the cardiac or peripheral angiography room types for interventional work.',
    when: ({ p }) => p.roomType === 'fluoro' || p.roomType === 'rf' || p.sources.some((s) => s.distribution === 'fluoro_rf'),
    go: () => ({ tab: 'sources' }),
  },
  {
    id: 'angioWorkload',
    section: '3. Workload & sources',
    title: 'Angiography workload and procedure mix confirmed',
    help: 'NCRP 147 assumes 160 mA·min per patient for cardiac and 64 mA·min per patient for peripheral angiography, and applies the peripheral data to neuroangiography. Long neuro-interventional cases (aneurysm coiling, AVM embolization, thrombectomy) can far exceed that, so consider the cardiac distribution or a higher N. Check that the lab’s procedure mix matches. Electrophysiology, structural heart and complex PCI can run longer; diagnostic-only labs run shorter. Choose the distribution that fits (e.g. a mixed IR/neuro suite: peripheral, or cardiac to be conservative), set patients/week from facility data including growth, and note the basis.',
    when: ({ p }) => ['cardiac', 'peripheral', 'neuro'].includes(p.roomType) || p.sources.some((s) => ['cardiac_angio', 'periph_angio', 'neuro_angio'].includes(s.distribution)),
    go: () => ({ tab: 'sources' }),
  },
  {
    id: 'angioGeometry',
    section: '3. Workload & sources',
    title: 'Scatter origin placed at the C-arm isocenter',
    help: 'Place the C-arm’s ● patient point at the isocenter (the patient on the table), on the floor plan and on an elevation. For a biplane lab, the NCRP 147 workload is per patient for the procedure, so model one source at the isocenter rather than one per plane, unless you have a measured basis for splitting the workload. Note your approach either way.',
    when: ({ p }) => ['cardiac', 'peripheral', 'neuro'].includes(p.roomType),
    go: () => ({ tab: 'sources' }),
  },
  {
    id: 'inRoomStaff',
    section: '3. Workload & sources',
    title: 'In-room staff protection addressed separately',
    help: 'Structural shielding protects people outside the room. Staff in the room during fluoroscopy rely on aprons, thyroid shields, ceiling-mounted and table-mounted shields, and distance. These are outside an NCRP 147 structural design; note who is responsible.',
    when: ({ p }) => !['rad', 'chest', 'ct', 'cbct', 'dexa', 'mammo', 'pet', 'nm'].includes(p.roomType) || p.sources.some((s) => ['fluoro_rf', 'cardiac_angio', 'periph_angio', 'neuro_angio'].includes(s.distribution)),
  },
  {
    id: 'breastVendor',
    section: '3. Workload & sources',
    title: 'Breast-imaging scatter data suit the unit',
    help: 'The DBT data (Yang et al. 2016, 2017) were measured on a Hologic Selenia Dimensions with a 24 × 29 cm field. Other vendors and models (and future software versions) differ in scatter pattern, kVp/filter use and tomo sweep. For another vendor, use their scatter data (e.g. as a manufacturer scatter map) or document why these data are conservative. Use the NCRP 147 2D distribution only for 2D-only units.',
    when: ({ p }) => p.roomType === 'mammo' || p.sources.some((s) => s.distribution === 'dbt' || s.distribution === 'mammo'),
    go: () => ({ tab: 'sources' }),
  },
  {
    id: 'dbtMix',
    section: '3. Workload & sources',
    title: 'DBT exam mix and patients/week reflect the clinic',
    help: 'Set views per patient for the clinic’s practice: screening vs diagnostic, combo vs 3D-only, ML/LM use. In Yang 2017 the screening rooms averaged about 114 patients/week and 9.0 views/patient; diagnostic rooms about 61 patients/week and 7.8 views/patient, with about 25% ML/LM views. Include growth.',
    when: ({ p }) => p.sources.some((s) => s.distribution === 'dbt'),
    go: () => ({ tab: 'sources' }),
  },
  {
    id: 'breastDoor',
    section: '4. Identify every barrier',
    title: 'Door position relative to the breast unit checked',
    help: 'DBT units have a strong scatter peak about 25° from the central ray. In Yang 2017, a standard 4.5 cm wood door was insufficient in 2 of 8 rooms where the side of the gantry faced the door; 20-gauge (0.95 mm) steel was added. Prefer mounting the unit on the wall opposite the door (NCRP 147, BIR 2012). Calculate each door, using wood as the material.',
    when: ({ p }) => p.roomType === 'mammo' || p.sources.some((s) => s.distribution === 'dbt'),
    go: () => ({ tab: 'barriers' }),
  },
  {
    id: 'dentalWorkload',
    section: '3. Workload & sources',
    title: 'Dental workloads entered (mA·min per week)',
    help: 'For each dental unit: images per week × mAs per image ÷ 60, averaged over several weeks (NCRP 145 Sec. F.2.1.2), or a Table F.3 estimate (low / medium / high volume). Table F.3 intraoral values assume single phase, E-speed film and a 40 cm cone: reduce by about 1/3 for constant potential and scale for receptor speed (digital sensors usually need less). Include growth.',
    when: ({ p }) => p.sources.some((s) => s.method === 'dental'),
    auto: ({ p }) => {
      const missing = p.sources.filter((s) => s.method === 'dental' && !(s.dental?.workload && s.dental.workload > 0)).map((s) => s.name);
      return missing.length ? fail(`No workload: ${names(missing)}`) : pass();
    },
    go: () => ({ tab: 'sources' }),
  },
  {
    id: 'dentalUnitData',
    section: '3. Workload & sources',
    title: 'Dental unit kVp, generator type and leakage rating from the spec sheet',
    help: 'Use the highest clinically used kVp, and the generator type (most current units are DC / high frequency: use constant potential). Leakage: most current tube heads meet the IEC limit of 0.25 mGy/h at 1 m, which lowers secondary shielding; units built only to the U.S. 0.1 R/h limit need the U.S. setting. Effective leakage current = maximum tube current × duty factor (e.g. 7 mA × 1/30 for intraoral; 15 mA × 1/20 for panoramic).',
    when: ({ p }) => p.sources.some((s) => s.method === 'dental'),
    go: () => ({ tab: 'sources' }),
  },
  {
    id: 'dentalOrientation',
    section: '4. Identify every barrier',
    title: 'Chair orientation and use factors set for each wall',
    help: 'NCRP 145 Table F.2: side walls U = 0.4, the wall behind the patient 0.2, the wall the patient faces, floor and ceiling 0. If the vertical-beam technique with a reclined patient is used, the floor becomes a primary barrier: add a primary contribution to the floor (Sec. F.2.1.3.1). Panoramic units need secondary barriers only.',
    when: ({ p }) => p.sources.some((s) => s.method === 'dental' && s.dental?.unit !== 'pano'),
    go: () => ({ tab: 'barriers' }),
  },
  {
    id: 'dentalOpenBay',
    section: '4. Identify every barrier',
    title: 'Open operatories and adjacent chairs considered',
    help: 'In open-bay layouts, a patient or staff member at the next chair is in an uncontrolled area. NCRP 145 Sec. F.4.2: a radiolucent partition between parallel chairs 2 m apart needed about 0.08 mm lead equivalent; orienting chairs back to back halves the primary. Add a barrier for each partition, using an occupancy that reflects how often the same person is there.',
    when: ({ p }) => p.sources.filter((s) => s.method === 'dental').length > 1,
    allowNA: true,
    go: () => ({ tab: 'barriers' }),
  },
  {
    id: 'dentalCbct',
    section: '3. Workload & sources',
    title: 'Cone-beam CT units handled separately',
    help: 'NCRP 145 (2004) does not cover dental cone-beam CT, which produces much more scatter than intraoral or panoramic units. Add a CBCT source (calculation method “Dental / maxillofacial CBCT”, from the vendor’s scatter at 1 m per scan) or digitize the vendor’s isodose plot as a scatter-map source, and note the basis. Mark N/A if the practice has no CBCT.',
    when: ({ p }) => p.roomType === 'dental' && !p.sources.some((s) => s.method === 'cbct'),
    allowNA: true,
    go: () => ({ tab: 'sources' }),
  },
  {
    id: 'cbctWorkload',
    section: '3. Workload & sources',
    title: 'CBCT protocols, scans per week and vendor scatter entered',
    help: 'AAPM TG-261 Sec. 3: obtain the scanner’s scatter data from the vendor and the maximum foreseen workload (scans per week for each protocol / field of view). Enter the maximum horizontal scatter at 1 m per scan for each protocol. Without vendor data, HPA-RPD-065 suggests assuming 40 µGy per scan at 120 kV; its maximum likely workloads are 20 scans/week (private practice) and 50 (hospital).',
    when: ({ p }) => p.sources.some((s) => s.method === 'cbct'),
    auto: ({ p }) => {
      const bad = p.sources
        .filter((s) => s.method === 'cbct')
        .filter((s) => {
          const rows = (s.cbct?.protocols ?? []).filter((r) => (r.scansPerWeek ?? 0) > 0);
          return !rows.length || rows.some((r) => !((r.uGyPerScan ?? 0) > 0));
        })
        .map((s) => s.name);
      return bad.length ? fail(`Scans/week or scatter per scan missing: ${names(bad)}`) : pass();
    },
    go: () => ({ tab: 'sources' }),
  },
  {
    id: 'cbctVendorData',
    section: '3. Workload & sources',
    title: 'CBCT scatter data are the vendor’s, for this model and the largest field of view used',
    help: 'Scatter grows with field of view, kV and mAs. Use the vendor’s scatter (isodose) data for the model being installed, at the protocols actually used, and keep a copy with the design. If 40 µGy per scan (HPA-RPD-065 default for an unknown scanner) is used, say so in the assumptions. For the floor and ceiling, the horizontal-plane maximum may not hold for units with a vertical scanning plane: use the vendor’s elevation data where given.',
    when: ({ p }) => p.sources.some((s) => s.method === 'cbct'),
    go: () => ({ tab: 'sources' }),
  },
  {
    id: 'cbctOperator',
    section: '4. Identify every barrier',
    title: 'CBCT operator position shielded',
    help: 'HPA-RPD-065 Sec. 2.5: at maximum scatter and 20 scans/week the operator would need to stand about 6.5 m from the patient, so the exposure switch normally sits behind a shielded wall or screen (typically more than 1.3 mm lead equivalent there) with a view of the patient. Add the operator position as a controlled barrier.',
    when: ({ p }) => p.sources.some((s) => s.method === 'cbct'),
    go: () => ({ tab: 'barriers' }),
  },
  {
    id: 'dexaWorkload',
    section: '3. Workload & sources',
    title: 'DXA scatter rate, exams per week and scan times entered',
    help: 'NCRP 147 Sec. 5.7: weekly scatter at 1 m = the manufacturer’s scattered air-kerma rate at 1 m × beam-on time per week. Count every exam each patient has (many facilities scan the spine and both hips on every patient, and may add forearm, whole-body, lateral or vertebral-fracture images), each with its scan time. Without the manufacturer’s figure, NCRP 147 gives up to 0.04 mGy/h for fan beam and about 0.002 mGy/h for pencil beam.',
    when: ({ p }) => p.sources.some((s) => s.method === 'dexa'),
    auto: ({ p }) => {
      const bad = p.sources.filter((s) => s.method === 'dexa' && dexaWeeklyAt1m(s.dexa).errors.length).map((s) => s.name);
      return bad.length ? fail(`Scatter rate, exams/week or scan time missing: ${names(bad)}`) : pass();
    },
    go: () => ({ tab: 'sources' }),
  },
  {
    id: 'dexaVendorData',
    section: '3. Workload & sources',
    title: 'DXA scatter rate and scan times are the manufacturer’s, for the protocols actually used',
    help: 'NCRP 147 Sec. 5.7 caveat 1: the manufacturer may quote only the minimum scan time, and the facility may choose longer scans (e.g. thick-patient modes or higher-resolution imaging), so ask what will be used. Imaging and lateral modes can scatter more: Hologic Horizon A/W/C quote < 0.01 mGy/h at 2 m for scans but at 3.5 m for images. Scatter from patients is usually lower than from the vendor’s phantom (caveat 3); no credit is taken for that here. Keep the vendor data with the design.',
    when: ({ p }) => p.sources.some((s) => s.method === 'dexa'),
    go: () => ({ tab: 'sources' }),
  },
  {
    id: 'dexaOperator',
    section: '4. Identify every barrier',
    title: 'DXA operator console placed as far from the table as practicable',
    help: 'NCRP 147 Secs. 2.2.9 and 5.7: the operator is usually not behind a barrier and relies on distance, so place the console as far from the table as practicable. Use the manufacturer’s distance where given (Hologic Horizon: 0.01 mGy/h at 2 m for scans, 3.5 m for images; GE iDXA: at least 1.83 m / 6 ft from the scanner centre). The IAEA suggests at least 1 m for pencil-beam and 2 m for fan-beam units, with a mobile screen if that cannot be met. Add the console as a controlled barrier (no material needed) to document the dose there.',
    when: ({ p }) => p.sources.some((s) => s.method === 'dexa'),
    go: () => ({ tab: 'barriers' }),
  },
  {
    id: 'petWorkload',
    section: '3. Workload & sources',
    title: 'PET workload: patients/week, activity, uptake and imaging times from the facility',
    help: 'AAPM TG-108: gather the study mix, 2D/3D acquisition, administered activities and uptake times from the institution and match them with the scanner vendor’s recommendations. TG-108’s illustrations use 555 MBq (15 mCi) F-18 FDG, 60 min uptake and 30 min imaging; a busy clinic scans 40 patients/week or more. Allow for growth.',
    when: ({ p }) => p.sources.some((s) => s.method === 'pet'),
    auto: ({ p }) => {
      const bad = p.sources
        .filter((s) => s.method === 'pet')
        .filter((s) => !((s.pet?.activityMBq ?? 0) > 0) || !((s.pet?.durationH ?? 0) > 0) || !((s.NOverride ?? p.patientsPerWeek ?? 0) > 0))
        .map((s) => s.name);
      return bad.length ? fail(`Activity, time or patients/week missing: ${names(bad)}`) : pass();
    },
    go: () => ({ tab: 'sources' }),
  },
  {
    id: 'petLocations',
    section: '3. Workload & sources',
    title: 'Every place an injected patient stays is a source',
    help: 'Each uptake bay or chair, the scanner, and any post-scan waiting area where patients stay (TG-108: “if the patients are kept in the clinic for any length of time after the study is completed, that area must also be included”). Consider also the dedicated patient toilet and the dose-drawing / hot lab (a syringe or vial is an unattenuated source: untick “patient”). For several uptake bays, add one source per bay and set the patients/week each one sees.',
    when: ({ p }) => p.sources.some((s) => s.method === 'pet'),
    go: () => ({ tab: 'sources' }),
  },
  {
    id: 'petGantry',
    section: '3. Workload & sources',
    title: 'Scanner self-shielding credit justified (or none taken)',
    help: 'TG-108 assumes no shielding by the tomograph (most conservative). The gantry can reduce the dose at some walls; for a 5-bed-position scan TG-108 estimates about 15–20% overall. Take a credit only with vendor data, and only for the walls and floor/ceiling it applies to.',
    when: ({ p }) => p.sources.some((s) => s.method === 'pet'),
    auto: ({ p }) => {
      const c = p.sources.filter((s) => s.method === 'pet' && (s.pet?.gantryCredit ?? 0) > 0).map((s) => `${s.name} ${Math.round(s.pet!.gantryCredit * 100)}%`);
      return c.length ? warn(`Scanner shielding credit taken: ${names(c)} — confirm with vendor data`) : pass('No credit taken (TG-108 conservative approach)');
    },
    go: () => ({ tab: 'sources' }),
  },
  {
    id: 'petNuclides',
    section: '3. Workload & sources',
    title: 'Radionuclides other than F-18 reviewed',
    help: 'TG-108 focuses on F-18. Nuclides with photons above 511 keV (Ga-68 1077 keV, Cu-64, Rb-82 776 keV, I-124, Zr-89 909 keV) need more lead than the 511 keV data predict: Wendt (AAPM 2020) shows I-124 and Zr-89 needing far more lead per HVL, and Ga-68 and Rb-82 more at deep transmission. The app solves their barriers only with their own broad-beam TVLs from the CNSC Radionuclide Information Booklet (Jan. 2023, preloaded in Project › Data tables › PET); a material without TVLs shows an error.',
    when: ({ p }) => p.sources.some((s) => s.method === 'pet'),
    auto: ({ p }) => {
      const hi = p.sources.filter((s) => s.method === 'pet' && HIGH_ENERGY_PET.has(s.pet?.nuclide ?? 'F18'));
      const missing = hi.filter((s) => !petFit(p.data.pet, s.pet!.nuclide, 'lead').fit || !(p.data.pet.nuclides[s.pet!.nuclide]?.gamma > 0)).map((s) => s.name);
      if (missing.length) return fail(`Γ or lead TVLs missing for high-energy nuclide: ${names(missing)} (Project › Data tables › PET)`);
      return hi.length ? warn(`High-energy nuclides solved with their own TVLs: ${names(hi.map((s) => s.name))} — confirm the values`) : pass();
    },
    go: () => ({ tab: 'sources' }),
  },
  {
    id: 'petCt',
    section: '3. Workload & sources',
    title: 'PET/CT: CT component added',
    help: 'The CT of a PET/CT needs its own shielding calculation, like any CT (TG-108). Add a CT source (NCRP 147 DLP method) with the PET/CT CT workload, including any diagnostic-only CT studies; the barrier sums it with the 511 keV dose. A room shielded for PET seldom needs more for the CT, but controlled areas more than about 3 m away can be CT-limited. Mark N/A for a PET-only scanner.',
    when: ({ p }) => p.sources.some((s) => s.method === 'pet'),
    allowNA: true,
    auto: ({ p }) => (p.sources.some((s) => s.method === 'ctDlp' || s.method === 'map') ? pass() : fail('No CT source')),
    go: () => ({ tab: 'sources' }),
  },
  {
    id: 'petCounting',
    section: '3. Workload & sources',
    title: 'Nearby gamma cameras, uptake probes and well counters considered',
    help: 'TG-108 “PET facilities located in nuclear medicine departments”: 511 keV photons raise the background of scintillation cameras (low/medium-energy collimators do not stop them), thyroid uptake probes and well counters. Keep them away from uptake rooms, the scanner and PET patient toilets, and do not point SPECT detectors at a PET source. Example 7 needed about 4 cm lead to cut a camera’s background to 1000 cpm; measure where possible. Mark N/A if there are none nearby.',
    when: ({ p }) => p.sources.some((s) => s.method === 'pet'),
    allowNA: true,
  },
  {
    id: 'nmWorkload',
    section: '3. Workload & sources',
    title: 'Nuclear medicine workload: studies/week, nuclides, activities and times from the facility',
    help: 'For each study type, get the number per week, nuclide, administered activity, the wait between administration and imaging, and the imaging time (CNSC REGDOC-2.5.6 Step 2; e.g. its cardiac example uses 370 MBq rest + 1100 MBq stress Tc-99m, 7 patients/day). Add one source per location per study type where they differ, and allow for growth.',
    when: ({ p }) => p.sources.some((s) => s.method === 'nm'),
    auto: ({ p }) => {
      const bad = p.sources
        .filter((s) => s.method === 'nm')
        .filter((s) => !((s.nm?.activityMBq ?? 0) > 0) || !((s.nm?.durationH ?? 0) > 0) || !((s.NOverride ?? p.patientsPerWeek ?? 0) > 0))
        .map((s) => s.name);
      return bad.length ? fail(`Activity, time or patients/week missing: ${names(bad)}`) : pass();
    },
    go: () => ({ tab: 'sources' }),
  },
  {
    id: 'nmLocations',
    section: '3. Workload & sources',
    title: 'Every place a patient or unsealed source stays is a source',
    help: 'Dose administration / injection, stress testing, injected-patient waiting, each camera, the thyroid uptake probe, patient toilets, therapy rooms, and the hot lab (syringes, vials and capsules out of their shields). REGDOC-2.5.6 Appendix A treats each location separately and sums the doses at each occupied point.',
    when: ({ p }) => p.sources.some((s) => s.method === 'nm'),
    go: () => ({ tab: 'sources' }),
  },
  {
    id: 'nmCredits',
    section: '3. Workload & sources',
    title: 'Excretion and patient self-attenuation credits justified (or none taken)',
    help: 'Γ is for an unshielded point source. REGDOC-2.5.6 and Oumano et al. (2025) take no credit for patient self-attenuation or decay; the patient does attenuate low-energy photons substantially, so the default is conservative. Take a credit only from measured patient dose rates or published biokinetics for the protocol.',
    when: ({ p }) => p.sources.some((s) => s.method === 'nm'),
    auto: ({ p }) => {
      const c = p.sources
        .filter((s) => s.method === 'nm' && ((s.nm?.voidFraction ?? 1) < 1 || (s.nm?.bodyTransmission ?? 1) < 1))
        .map((s) => s.name);
      return c.length ? warn(`Excretion or self-attenuation credit taken: ${names(c)} — document the basis`) : pass('No credit taken (conservative)');
    },
    go: () => ({ tab: 'sources' }),
  },
  {
    id: 'nmHighEnergy',
    section: '3. Workload & sources',
    title: 'Deep transmission set by minor high-energy photons reviewed',
    help: 'Beyond the first TVL, minor high-energy emissions govern: I-123’s 529 keV (1.4%) makes its second lead TVL 12.3 mm against 1.4 mm for the first, and Ga-67 and I-131 harden similarly. Thin lead that suits Tc-99m may do far less for these nuclides, and a barrier designed for Tc-99m alone may not suit a later change to I-131, Ga-67 or In-111.',
    when: ({ p }) => p.sources.some((s) => s.method === 'nm'),
  },
  {
    id: 'nmCounting',
    section: '3. Workload & sources',
    title: 'Camera, uptake probe and well counter backgrounds considered',
    help: 'Injected patients and the hot lab raise the background of gamma cameras, thyroid uptake probes and well counters. Keep waiting areas and toilets away from them and check the background at the detector positions; this often needs more shielding than the dose limits do. Mark N/A if not applicable.',
    when: ({ p }) => p.sources.some((s) => s.method === 'nm'),
    allowNA: true,
  },
  {
    id: 'sourcesMatch',
    section: '3. Workload & sources',
    title: 'Sources match how the room is used',
    help: 'Typically a Table (floor/other barriers) and a Wall bucky (chest bucky). Delete sources the room doesn’t have, and check each source’s workload distribution and any N override.',
    go: () => ({ tab: 'sources' }),
  },
  {
    id: 'sourcesPlaced',
    section: '3. Workload & sources',
    title: 'Sources placed on every drawing that has barrier lines',
    help: 'Each source used by an automatic distance needs a marker on the drawing that holds that barrier’s line, e.g. on the floor plan for walls and on the elevation for the floor and ceiling.',
    when: ({ p }) => p.barriers.some((b) => b.geometry && b.contributions.some((c) => c.distance.mode === 'auto')),
    auto: ({ p }) => {
      const missing: string[] = [];
      for (const b of p.barriers) {
        if (!b.geometry) continue;
        for (const c of b.contributions) {
          if (c.distance.mode !== 'auto') continue;
          const s = p.sources.find((x) => x.id === c.sourceId);
          if (!s) continue;
          if (!contributionOrigin(c, s, b.geometry.imageId)) {
            const img = p.images.find((i) => i.id === b.geometry!.imageId)?.name ?? '?';
            const key = `${s.name} on ${img}`;
            if (!missing.includes(key)) missing.push(key);
          }
        }
      }
      return missing.length ? fail(`Place: ${names(missing)}`) : pass();
    },
    go: () => ({ tab: 'sources' }),
  },
  {
    id: 'tubePoints',
    section: '3. Workload & sources',
    title: 'Tube (focal spot) points placed for primary beams',
    help: 'Primary distances are measured from the focal spot, e.g. at the SID (typically 72″/183 cm) from the wall bucky, or above the table for floor primary. Without a tube point the patient point is used instead.',
    when: ({ results }) => results.some((r) => r.contributions.some((c) => c.contribution.kind === 'primary' && c.contribution.distance.mode === 'auto')),
    auto: ({ results }) => {
      const fb = results.flatMap((r) =>
        r.contributions.filter((c) => c.contribution.kind === 'primary' && c.auto?.fallback).map(() => r.barrier.name),
      );
      return fb.length ? warn(`Measured from patient point: ${names(fb)}`) : pass();
    },
    go: () => ({ tab: 'sources' }),
  },

  // ---------------- 4. Identify barriers ----------------
  {
    id: 'walls',
    section: '4. Identify every barrier',
    title: 'Every wall of the room has a barrier',
    help: 'Include walls next to spaces that seem unoccupied (storage, mechanical, exterior). Low occupancy still needs a calculation, and the result may be “none required”. Exterior walls: consider outdoor areas and neighbouring buildings.',
    auto: ({ p }) => {
      const n = p.barriers.filter((b) => b.location === 'wall').length;
      return n >= 4 ? pass(`${n} wall barriers`) : warn(`${n} wall barrier(s) — most rooms have at least 4`);
    },
    go: () => ({ tab: 'barriers' }),
  },
  {
    id: 'doors',
    section: '4. Identify every barrier',
    title: 'Doors included',
    help: 'Each door is its own barrier, often with T = 1/8 for corridor doors. Specify lead in the door leaf and frame.',
    allowNA: true,
    auto: ({ p }) => (p.barriers.some((b) => b.location === 'door') ? pass() : fail('No door barriers')),
    go: () => ({ tab: 'barriers' }),
  },
  {
    id: 'floor',
    section: '4. Identify every barrier',
    title: 'Floor (room below) evaluated',
    help: 'Required unless the room is slab-on-grade with nothing below. Mark N/A and note the reason if so.',
    allowNA: true,
    auto: ({ p }) => (p.barriers.some((b) => b.location === 'floor') ? pass() : fail('No floor barrier')),
    go: () => ({ tab: 'barriers' }),
  },
  {
    id: 'ceiling',
    section: '4. Identify every barrier',
    title: 'Ceiling (room above) evaluated',
    help: 'Required when there is an occupied floor above. Mark N/A and note the reason (e.g. roof with no access) if not.',
    allowNA: true,
    auto: ({ p }) => (p.barriers.some((b) => b.location === 'ceiling') ? pass() : fail('No ceiling barrier')),
    go: () => ({ tab: 'barriers' }),
  },
  {
    id: 'petAboveBelow',
    section: '4. Identify every barrier',
    title: 'PET: rooms above and below included',
    help: 'Annihilation radiation is penetrating: TG-108 requires the areas above and below the uptake and scanner rooms to be evaluated, not just adjacent rooms. Typical distances (Fig. 5): patient 1 m above the floor, occupied point 0.5 m above the floor above and 1.7 m above the floor below. A 10 cm slab only reduces the dose by about 2.5×; enter it as existing concrete.',
    when: ({ p }) => p.sources.some((s) => s.method === 'pet'),
    auto: ({ p }) => {
      const has = (loc: string) => p.barriers.some((b) => b.location === loc && b.contributions.some((c) => p.sources.find((s) => s.id === c.sourceId)?.method === 'pet'));
      const miss = [!has('floor') && 'floor', !has('ceiling') && 'ceiling'].filter(Boolean) as string[];
      return miss.length ? fail(`No PET ${miss.join(' or ')} barrier`) : pass();
    },
    allowNA: true,
    go: () => ({ tab: 'barriers' }),
  },
  {
    id: 'nmAboveBelow',
    section: '4. Identify every barrier',
    title: 'Nuclear medicine: rooms above and below considered',
    help: 'Evaluate occupied areas above and below camera, waiting and especially therapy rooms (I-131, Lu-177), entering the slab as existing concrete. Oumano et al. (2025) note that scatter over and under a wall becomes significant once the required transmission is below about 0.01, so carry wall shielding to the deck there.',
    when: ({ p }) => p.sources.some((s) => s.method === 'nm'),
    auto: ({ p }) => {
      const has = (loc: string) => p.barriers.some((b) => b.location === loc && b.contributions.some((c) => p.sources.find((s) => s.id === c.sourceId)?.method === 'nm'));
      const miss = [!has('floor') && 'floor', !has('ceiling') && 'ceiling'].filter(Boolean) as string[];
      return miss.length ? fail(`No nuclear medicine ${miss.join(' or ')} barrier`) : pass();
    },
    allowNA: true,
    go: () => ({ tab: 'barriers' }),
  },
  {
    id: 'booth',
    section: '4. Identify every barrier',
    title: 'Control booth / operator position evaluated',
    help: 'The operator area is usually a controlled area (P = 0.1 mGy/wk). Include the booth barrier and its viewing window.',
    allowNA: true,
    auto: ({ p }) => (p.barriers.some((b) => b.controlled) ? pass() : fail('No controlled-area barrier')),
    go: () => ({ tab: 'barriers' }),
  },
  {
    id: 'openings',
    section: '4. Identify every barrier',
    title: 'Windows, penetrations and pass-throughs considered',
    help: 'Viewing windows, ducts, electrical boxes, pass-boxes and gaps at joints all need protection equal to the barrier they are in.',
  },

  // ---------------- 5. Barrier inputs ----------------
  {
    id: 'adjacent',
    section: '5. Barrier inputs',
    title: 'Adjacent area named for every barrier',
    help: 'Name the space beyond each barrier (e.g. “Office 104”, “Public corridor”). This is how the client reads the recommendations.',
    when: ({ p }) => p.barriers.length > 0,
    auto: ({ results }) => {
      const m = results.filter((r) => !r.barrier.adjacentArea.trim()).map((r) => r.barrier.name);
      return m.length ? fail(`Missing: ${names(m)}`) : pass();
    },
    go: (ctx) => firstBarrier(ctx, (r) => !r.barrier.adjacentArea.trim()),
  },
  {
    id: 'occupancy',
    section: '5. Barrier inputs',
    title: 'Occupancy factors reviewed (NCRP 147 Table 4.1)',
    help: 'Confirm with the facility how each adjacent space is, and will be, used. Consider likely future uses: an office later used as a lounge, or storage turned into a workroom. Use T = 1 when in doubt.',
    when: ({ p }) => p.barriers.length > 0,
  },
  {
    id: 'controlled',
    section: '5. Barrier inputs',
    title: 'Controlled / uncontrolled classification confirmed',
    help: 'Only areas whose occupancy is controlled and whose staff are trained radiation workers (under the radiation safety program) are controlled areas. Everything else, including staff offices, is uncontrolled.',
    when: ({ p }) => p.barriers.length > 0,
  },
  {
    id: 'secondaryAll',
    section: '5. Barrier inputs',
    title: 'Each barrier has secondary radiation from every source',
    help: 'Scatter and leakage from table exams AND wall-bucky exams reach every barrier, and are summed.',
    when: ({ p }) => p.barriers.length > 0 && p.sources.length > 0,
    auto: ({ p }) => {
      const m = p.barriers
        .filter((b) => p.sources.some((s) => !b.contributions.some((c) => c.kind === 'secondary' && c.sourceId === s.id)))
        .map((b) => b.name);
      return m.length ? warn(`Missing a source’s secondary: ${names(m)}`) : pass();
    },
    go: (ctx) =>
      firstBarrier(ctx, (r) => ctx.p.sources.some((s) => !r.barrier.contributions.some((c) => c.kind === 'secondary' && c.sourceId === s.id))),
  },
  {
    id: 'primaryBarriers',
    section: '5. Barrier inputs',
    title: 'Primary barriers identified',
    help: 'Primary beam: the wall behind the wall bucky (chest bucky, U = 1), the floor under the table (rad tube; in R&F rooms the overhead rad tube, U = 1), and any wall used for cross-table laterals. Every other barrier is secondary only. Fluoroscopy and angiography tubes never have a primary contribution, because their beams are intercepted by the image receptor.',
    when: ({ p }) => p.barriers.length > 0,
    auto: ({ p }) => {
      const hasPri = (pred: (b: Project['barriers'][number]) => boolean) =>
        p.barriers.some((b) => pred(b) && b.contributions.some((c) => c.kind === 'primary'));
      const missing: string[] = [];
      if (p.sources.some((s) => s.distribution === 'rad_chest_bucky') && !hasPri((b) => b.location === 'wall'))
        missing.push('no wall has wall-bucky primary');
      const floorPrimarySource = p.sources.some((s) => s.distribution === 'rad_floor_other' || s.distribution === 'rad_rf');
      if (floorPrimarySource && p.barriers.some((b) => b.location === 'floor') && !hasPri((b) => b.location === 'floor'))
        missing.push('floor has no primary');
      const secOnlyPrimary = p.barriers.filter((b) =>
        b.contributions.some((c) => c.kind === 'primary' && isSecondaryOnly(p.sources.find((s) => s.id === c.sourceId)?.distribution ?? c.distribution)),
      );
      if (secOnlyPrimary.length)
        missing.push(`fluoro/angio source set as primary on ${names(secOnlyPrimary.map((b) => b.name))} (NCRP 147: secondary only)`);
      return missing.length ? warn(missing.join('; ')) : pass();
    },
    go: () => ({ tab: 'barriers' }),
  },
  {
    id: 'lines',
    section: '5. Barrier inputs',
    title: 'Every contribution has a distance',
    help: 'Draw each barrier line (Barrier › Draw line), or pick a measured or typed distance for each contribution.',
    when: ({ p }) => p.barriers.length > 0,
    auto: ({ results }) => {
      const m = results
        .filter((r) => r.contributions.some((c) => c.distanceM === null))
        .map((r) => r.barrier.name);
      return m.length ? fail(`No distance: ${names(m)}`) : pass();
    },
    go: (ctx) => firstBarrier(ctx, (r) => r.contributions.some((c) => c.distanceM === null)),
  },
  {
    id: 'offsets',
    section: '5. Barrier inputs',
    title: 'Distance adjustments follow NCRP 147 Sec. 4.2',
    help: 'Walls/doors: +0.3 m beyond the barrier. Floor: line on the floor below, −1.7 m. Ceiling: line on the floor above, +0.5 m. Accept with a note if you deliberately drew to the occupied point instead.',
    when: ({ p }) => p.barriers.length > 0,
    auto: ({ p }) => {
      const odd = p.barriers
        .filter((b) => b.location !== 'other' && b.contributions.some((c) => Math.abs(c.distance.offsetM - defaultOffsetM(b.location)) > 1e-9))
        .map((b) => b.name);
      return odd.length ? warn(`Non-standard adjustment: ${names(odd)}`) : pass();
    },
    go: (ctx) =>
      firstBarrier(ctx, (r) =>
        r.barrier.contributions.some((c) => r.barrier.location !== 'other' && Math.abs(c.distance.offsetM - defaultOffsetM(r.barrier.location)) > 1e-9),
      ),
  },
  {
    id: 'existing',
    section: '5. Barrier inputs',
    title: 'Existing materials confirmed before being credited',
    help: 'Only credit materials you have confirmed (slab thickness and density, existing lead) from drawings or a site visit. Concrete fits assume standard-weight concrete; lightweight concrete or concrete on metal deck needs adjusting.',
    when: ({ p }) => p.barriers.some((b) => b.existing.some((l) => l.mm > 0)),
  },
  {
    id: 'preshield',
    section: '5. Barrier inputs',
    title: 'Preshielding credited only where appropriate',
    help: 'x_pre (bucky 0.85 mm Pb, cross-table 0.3 mm Pb) applies only to primary beams that pass through the image receptor. Do not credit it where exams are done without the bucky (e.g. tabletop or stretcher exams).',
    when: ({ p }) => p.barriers.some((b) => b.contributions.some((c) => c.kind === 'primary' && c.preshield !== 'none')),
  },

  // ---------------- 6. Results ----------------
  {
    id: 'complete',
    section: '6. Results',
    title: 'All barriers calculate without errors',
    help: 'Open each barrier marked “incomplete” to see what is missing.',
    when: ({ p }) => p.barriers.length > 0,
    auto: ({ results }) => {
      const bad = results.filter((r) => !r.ok).map((r) => r.barrier.name);
      return bad.length ? fail(`Incomplete: ${names(bad)}`) : pass(`${results.length} barrier(s) calculated`);
    },
    go: (ctx) => firstBarrier(ctx, (r) => !r.ok),
  },
  {
    id: 'warnings',
    section: '6. Results',
    title: 'Barrier warnings reviewed',
    help: 'Short distances (< 0.5 m) and missing tube points usually point to a drawing error.',
    when: ({ p }) => p.barriers.length > 0,
    auto: ({ results }) => {
      const w = results.filter((r) => r.warnings.some((x) => !/data tables/.test(x))).map((r) => r.barrier.name);
      return w.length ? warn(`Warnings on: ${names(w)}`) : pass();
    },
    go: (ctx) => firstBarrier(ctx, (r) => r.warnings.some((x) => !/data tables/.test(x))),
  },
  {
    id: 'sanity',
    section: '6. Results',
    title: 'Results checked for reasonableness',
    help: 'Compare with experience. A typical rad room needs about 1/32″–1/16″ lead on secondary walls, and more on the wall-bucky wall. Investigate any result that is much higher or lower than expected.',
    when: ({ p }) => p.barriers.length > 0,
  },
  {
    id: 'dexaNone',
    section: '6. Results',
    title: 'DXA: structural shielding needed only where shown',
    help: 'NCRP 147 Secs. 2.2.9 and 5.7: DXA scatter is so low that structural shielding is not required in most cases (< 50 patients per week). Where a barrier does need shielding, first check the workload and scan times, and consider moving the table so it is closest to a partially occupied area such as a corridor, or a larger room (Sec. 5.7 caveat 2). Confirm with a survey during a patient scan or with a phantom.',
    when: ({ p }) => p.barriers.length > 0 && p.sources.some((s) => s.method === 'dexa'),
    auto: ({ results }) => {
      const dexaOnly = results.filter((r) => r.contributions.length && r.contributions.every((c) => c.source?.method === 'dexa'));
      if (!dexaOnly.length) return pass();
      if (dexaOnly.some((r) => !r.ok)) return warn('Some DXA barriers could not be calculated yet');
      const need = dexaOnly.filter((r) => (r.requiredMm ?? 0) > 0).map((r) => r.barrier.name);
      return need.length
        ? warn(`Shielding calculated for ${names(need)}: NCRP 147 expects none in most DXA rooms, so check the workload, scan times and table position`)
        : pass(`No structural shielding needed at any of ${dexaOnly.length} DXA barrier(s)`);
    },
    go: () => ({ tab: 'barriers' }),
  },
  {
    id: 'height',
    section: '6. Results',
    title: 'Shielding height and continuity specified',
    help: 'Lead to at least 2.1 m (7 ft) above the floor, continuous at joints, frames, outlets and penetrations (overlapping or backed). The report states this, so add any project-specific details in Project › Assumptions.',
  },

  // ---------------- 7. QA & report ----------------
  {
    id: 'data',
    section: '7. QA & report',
    title: 'NCRP 147 data tables verified',
    help: 'Check K values, fit parameters, use factors and preshielding against NCRP Report No. 147, then mark them verified (Project › Data tables). The report is stamped DRAFT until you do.',
    auto: ({ p }) => (p.data.verification.verified ? pass(`by ${p.data.verification.by || '—'}`) : fail('Not verified')),
    go: () => ({ tab: 'project' }),
  },
  {
    id: 'assumptions',
    section: '7. QA & report',
    title: 'Project-specific assumptions recorded',
    help: 'Record wall construction, slab type and thickness, future-use assumptions, and anything the client must know (Project › Assumptions).',
    auto: ({ p }) => (p.assumptions.trim() ? pass() : warn('No project-specific assumptions entered')),
    go: () => ({ tab: 'project' }),
  },
  {
    id: 'reviewReport',
    section: '7. QA & report',
    title: 'Report reviewed and signed by the Qualified Expert',
    help: 'Read the full report, including the drawings and the calculations for each barrier.',
  },
  {
    id: 'survey',
    section: '7. QA & report',
    title: 'Post-construction shielding survey recommended',
    help: 'NCRP 147 recommends verifying the shielding after construction (visual inspection during construction and/or a transmission survey).',
  },
  {
    id: 'saved',
    section: '7. QA & report',
    title: 'Project file saved',
    help: 'Use Save to keep a copy of the project (with drawings) for your records and future changes. Browser autosave is not a backup.',
  },
];

export interface EvaluatedItem {
  item: CheckItem;
  auto: AutoResult | null;
  state: CheckState;
  outcome: ItemOutcome;
}

export function evaluateChecklist(p: Project, results?: BarrierResult[]): EvaluatedItem[] {
  const ctx: CheckContext = { p, results: results ?? p.barriers.map((b) => computeBarrier(b, p)) };
  return CHECK_ITEMS.filter((it) => !it.when || it.when(ctx)).map((item) => {
    const state = p.checklist?.[item.id] ?? { checked: false, na: false, note: '' };
    const auto = item.auto ? item.auto(ctx) : null;
    let outcome: ItemOutcome;
    if (state.na && item.allowNA) outcome = 'na';
    else if (auto) {
      if (auto.status === 'pass') outcome = 'done';
      else if (auto.status === 'warn') outcome = state.checked ? 'accepted' : 'warn';
      else outcome = 'fail';
    } else outcome = state.checked ? 'done' : 'open';
    return { item, auto, state, outcome };
  });
}

export const isComplete = (o: ItemOutcome) => o === 'done' || o === 'na' || o === 'accepted';

export function checklistGo(item: CheckItem, p: Project, results: BarrierResult[]): GoTarget | null {
  return item.go ? item.go({ p, results }) : null;
}
