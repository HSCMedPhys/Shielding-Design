// Explanatory text for the info (i) buttons next to inputs: what the app is asking for and why the calculation needs it.
// Kept in one place so the wording can be reviewed and edited together. Shown only in the editing panels, never in
// the generated report.

export const TIPS = {
  // ── Sources tab ────────────────────────────────────────────────────────────
  roomType:
    'The kind of room being shielded. It picks the default sources, data tables and report wording that fit that modality (NCRP 147 for medical x-ray and CT, NCRP 145 for dental, TG-261/HPA for CBCT, TG-108 for PET, CNSC REGDOC-2.5.6 for nuclear medicine). You can still mix calculation methods source by source.',
  calcMethod:
    'How this source’s unshielded weekly air kerma at 1 m is worked out. Each method follows a different report: NCRP 147 K¹ per patient from a workload distribution, CT dose-length product (NCRP 147 Sec. 5.6), a vendor scatter map, NCRP 145 dental, CBCT vendor scatter per scan, DXA scatter rate × beam-on time (NCRP 147 Sec. 5.7), PET (AAPM TG-108) or a nuclear medicine source (Γ × activity × time).',
  workloadDistribution:
    'The NCRP 147 survey workload distribution for this kind of room (Table 4.3). It sets the unshielded kerma per patient at 1 m (K¹ₚ for primary, Table 4.5; K¹sec for leakage + scatter, Table 4.7) and the transmission fit (Appendix A). The spread of kVp used clinically decides how penetrating the beam is, so pick the one that matches how the room is used.',
  sourcePatients:
    'Patients per week (N) for this source only. Leave blank to use the room’s N on the Barriers tab. Weekly kerma is directly proportional to N, so use a realistic busy-week figure that allows for growth over the life of the barrier.',
  ctProcedures:
    'Number of CT procedures per week of this type. Head and body scans scatter differently (different κ in NCRP 147 Sec. 5.6), so they are counted separately and the scatter from each is added.',
  ctDlp:
    'Dose-length product per procedure (mGy·cm). NCRP 147 Sec. 5.6 estimates scatter kerma at 1 m as κ × DLP, so DLP is the CT workload. Use the facility’s protocol DLPs where possible; a blank field uses the data-table default.',
  ctContrast:
    'Many CT exams are repeated after contrast injection. NCRP 147 Sec. 5.6 raises the workload by this factor to cover the extra scans. Leave ticked unless you know the protocol mix has no repeats.',
  transmissionBasis:
    'Which broad-beam transmission curve (Archer α, β, γ fit) turns the required transmission B into a barrier thickness. CT scatter is harder than general radiographic scatter, so NCRP 147 gives separate CT secondary fits (Figs. A.2/A.3). Otherwise use a fit at the highest clinical kVp, or the workload distribution’s own fit.',
  transmissionKvp:
    'Tube potential for the transmission fit. Use the highest kVp that is routinely used: a higher kVp gives a more penetrating beam and a thicker barrier, which is the conservative choice.',
  scatterMaps:
    'Vendor isodose (scatter) plots for this unit. The app reads the kerma at each barrier point from the map and multiplies by the weekly workload in the map’s own units (e.g. scans/week, or mAs/week ÷ 100). Use the plan view for walls and the elevation view for floor and ceiling.',
  mapMirror:
    'Tick if the room drawing shows the unit flipped left-to-right compared with the vendor’s map, so the map is read on the correct side of the table.',
  dbtMix:
    'Views per patient of each kind. NCRP 147 predates tomosynthesis, so DBT scatter uses per-view scatter at 1 m from Yang et al. (J Radiol Prot 2017). Weekly scatter = Σ (views × scatter per view) × patients per week.',
  cbctProtocols:
    'For each protocol or field of view: scans per week and the vendor’s maximum scatter air kerma at 1 m per scan. Their product, summed, is the weekly unshielded kerma at 1 m (AAPM TG-261; HPA-RPD-065). Use the largest-FOV, highest-dose value if you are not sure which protocols will be used.',
  // PET
  petNuclide:
    'Sets the half-life (for decay before and during the stay) and the dose-rate constant and transmission data. F-18, C-11, N-13 and O-15 use TG-108’s 511 keV data; higher-energy emitters such as Ga-68 or I-124 use their own broad-beam layers because their extra photons penetrate further.',
  petActivity:
    'Administered activity per patient (MBq). The dose rate from the patient is directly proportional to it (TG-108).',
  petDelay:
    'Time from injection until the patient arrives here. Activity decays by exp(−0.693 t / T½) before the stay starts (TG-108 F_u), so rooms visited later in the workflow see less activity. Use 0 for the injection/uptake room.',
  petDuration:
    'How long each patient stays here: the uptake time, or the scan time in the scanner room. TG-108 integrates the decaying dose rate over this time (the R_t factor).',
  petPatients:
    'Patients per week who spend time at this location. Leave blank to use the room’s N. Weekly dose scales directly with it.',
  simultaneous:
    'Most patients (or sources) here at the same time in the busiest hour. Used only for the dose-in-any-one-hour check for uncontrolled areas, not for the weekly design goal.',
  petVoided:
    'Tick if patients void before this stage (usually before imaging). TG-108 reduces the activity to the fraction shown to account for excreted activity.',
  petPatientSource:
    'Tick when the source is a patient: the body absorbs part of the 511 keV emission, so the patient dose-rate constant is used (TG-108; F-18 value set in Project › Data tables). Untick for a syringe, vial or other unshielded point source.',
  petGantry:
    'Fraction of the dose rate stopped by the PET/CT gantry while the patient is in the scanner. 0 (no credit) is conservative; enter a value only with vendor or published data.',
  // NM
  nmNuclide:
    'Sets the dose-rate constant Γ, half-life and first/second TVLs for lead, steel and concrete (CNSC Radionuclide Information Booklet). The two-TVL model of CNSC REGDOC-2.5.6 Eq. 1 turns the required transmission into a thickness.',
  nmActivity:
    'Administered activity per patient, or the activity of the syringe, vial or capsule (MBq). The dose rate is Γ × activity ÷ distance², so it scales directly.',
  nmDelay:
    'Time from administration until the patient (or source) arrives here. Physical decay over this time reduces the activity present. Use 0 for an injection room or hot lab.',
  nmDuration:
    'Time each patient (or unshielded source) spends here. The weekly dose is the dose rate integrated over this time and multiplied by the number per week.',
  nmPatients:
    'Patients (or source handlings) per week at this location. Leave blank to use the room’s N. Weekly dose scales directly with it.',
  nmVoidFraction:
    'Fraction of the administered activity still in the patient after excretion. 1 = no credit, which is conservative. Use a smaller value only with published or measured biokinetic data for the protocol, and cite it.',
  nmBodyTransmission:
    'Fraction of the photons that escape the patient’s body. 1 treats the patient as a point source in air, which is conservative. Use a smaller value only with a cited source (e.g. a published patient self-attenuation table).',
  nmDecay:
    'Ticked: corrects for decay during the stay with TG-108’s R_t factor, which matters for short half-lives and long stays. Unticked: uses the activity at arrival for the whole stay, which matches CNSC REGDOC-2.5.6 hand calculations and is more conservative.',
  // DXA
  dexaBeam:
    'Pencil-beam units produce much less scatter than fan-beam or cone-beam units. The choice filters the vendor presets; the scatter rate below should come from the actual model’s data.',
  dexaScatter:
    'Scatter air kerma rate at 1 m from the patient while the beam is on, from the manufacturer’s data. NCRP 147 Sec. 5.7: weekly kerma at 1 m = this rate × total beam-on time per week.',
  dexaKvp:
    'The highest tube potential the unit uses. It selects the transmission data (asymptotic HVL) used to size the barrier.',
  dexaExams:
    'Exams per week and the scan time of each give the total beam-on time per week, which multiplies the scatter rate above.',
  // Dental
  dentalUnit:
    'Intraoral or panoramic. NCRP 145 uses different default use factors, field sizes and leakage duty factors for each, and intraoral units get credit for attenuation by the patient and image receptor.',
  dentalGenerator:
    'Constant-potential (DC) generators produce more output per mA·min than single-phase units at the same kVp. NCRP 145 gives a separate output K_W for each (Eqs. F.8 and F.9).',
  dentalKvp:
    'The highest kVp used clinically. It sets the output per mA·min and the transmission curves (NCRP 145 App. F). Higher kVp is more penetrating, so use the highest routinely used.',
  dentalWorkload:
    'Weekly workload W in mA·min: images per week × mAs per image ÷ 60, or an NCRP 145 Table F.3 estimate. Unshielded kerma = K_W × W, so it scales directly.',
  dentalApt:
    'Fraction of the intraoral primary beam that passes through the patient and image receptor (NCRP 145 Fig. F.4: about 0.05–0.125 for 50–100 kVp). It reduces the primary kerma reaching the wall.',
  dentalLeakage:
    'Maximum leakage from the tube housing at 1 m allowed by the regulation the unit was built to (US 21 CFR 1020.30 or IEC). It sets the leakage component of the secondary radiation.',
  dentalLeakageMa:
    'Maximum tube current × duty factor (NCRP 145 Sec. F.2.1.5). Leakage is specified at the maximum continuous rating, so this converts it to a weekly leakage kerma.',
  dentalScatterAngle:
    'Angle between the primary beam and the line from the patient to the barrier. Scatter per unit primary kerma depends on this angle (NCRP 145 App. F); 90° is the usual default.',
  dentalField:
    'Beam area at the stated distance from the focal spot. The amount of scatter is proportional to the irradiated area (NCRP 145 Eq. F.5).',

  // ── Barriers tab ───────────────────────────────────────────────────────────
  patientsPerWeek:
    'Total patients per week in the room (N). NCRP 147’s K¹ values are kerma per patient, so the unshielded weekly kerma is N × K¹. Use a realistic busy-week figure that allows for growth over the life of the barrier.',
  workloadNote:
    'Where the workload came from (facility estimate, RIS data, growth allowance). It is printed in the report so a reviewer can judge the basis.',
  barrierName: 'Your name for this barrier (e.g. “North wall”, “Control booth window”). Used in the drawings, results and report.',
  barrierType:
    'Wall, door, window, floor or ceiling. Floor and ceiling barriers use the NCRP 147 Sec. 4.2 occupied-point heights and the forward/backscatter secondary values.',
  adjacentArea:
    'What is on the other side (office, corridor, exam room, outdoors…). It guides the occupancy factor and controlled/uncontrolled choice and appears in the report.',
  sharedPoint:
    'Give barriers that face the same occupied place the same name. The doses through all of them are added at that place and compared with its one design goal P (TG-108; Wendt, AAPM 2020).',
  areaClass:
    'Controlled areas are occupied only by trained radiation workers; everywhere else is uncontrolled. This sets the design goal P the barrier must meet (NCRP 147 Sec. 1.4: 0.1 mGy/week controlled, 0.02 mGy/week uncontrolled; editable in Project › Data tables).',
  occupancy:
    'Occupancy factor T: the fraction of the time the source is in use that the most-exposed person spends at the occupied point (NCRP 147 Table 4.1). The barrier must bring the weekly kerma down to P/T, so a lower T allows a thinner barrier.',
  material:
    'The shielding material to solve the thickness for. Each material has its own transmission fits, so the required thickness differs (lead, concrete, gypsum, steel, glass…).',
  storyHeight:
    'Floor-to-floor height, including the slab. With it the app can place the barrier line on this room’s floor and work out the distance to the occupied point: 1.7 m above the floor below, or 0.5 m above the floor above (NCRP 147 Sec. 4.2). Leave blank to measure on a section drawing instead.',
  barrierNotes: 'Free-text notes for this barrier, such as construction details or assumptions. They appear in the report.',
  contribType:
    'Primary: the useful beam is aimed at this barrier. Secondary: only leakage from the tube housing and scatter from the patient reach it. Primary barriers usually need much more shielding.',
  contribSource:
    'Which source (and so which exam position on the drawing) this radiation comes from. With a source chosen, distances can be measured automatically from its tube or patient point.',
  useFactor:
    'Use factor U: the fraction of the primary-beam workload aimed at this barrier (NCRP 147 Table 4.4). Primary kerma is multiplied by U.',
  useFactorDental:
    'Use factor U: the fraction of the primary-beam workload aimed at this barrier. NCRP 145 Table F.2 suggests 0.4 for side walls and 0.2 for the wall behind the patient for intraoral units.',
  preshielding:
    'Attenuation by the image receptor and its support (table or wall bucky, cross-table cassette holder) before the beam reaches the barrier (NCRP 147 Table 4.6). It is credited as the lead-equivalent shown and subtracted from the required thickness.',
  secondaryK:
    'Which NCRP 147 Table 4.7 secondary value to use. Walls see leakage + side scatter (about 90°); floors and ceilings see leakage + forward or backscatter, which is higher.',
  outsidePrimary:
    'For scatter that cannot reach the part of the wall inside the primary beam (e.g. it is blocked by the image receptor). The primary-beam area and the rest of the wall are then solved separately (NCRP 147 Sec. 5.3.3).',
  distance:
    'Distance from the source (tube focal spot for primary, patient for secondary) to the occupied point beyond the barrier. Kerma falls off as 1/d², so this matters a lot. Automatic uses the drawn points and barrier line; or pick a measurement, or type it in.',
  distanceAdjust:
    'Added to the drawn distance to reach the occupied point (NCRP 147 Sec. 4.2): +0.3 m beyond a wall, −1.7 m when the line is on the floor of the room below, +0.5 m when it is on the floor of the room above.',

  // ── Project › Data tables ─────────────────────────────────────────────────
  designGoals:
    'Design goal P: the weekly air kerma the shielding must not exceed at the occupied point (NCRP 147 Sec. 1.4: 0.1 mGy/week controlled, 0.02 mGy/week uncontrolled). Change only if your regulator or institution requires different values.',
  petPatientConstant:
    'Dose rate at 1 m per MBq from an F-18 patient, including absorption in the body. TG-108 used 0.092 (Γ 0.143 × 0.64); the default here is 0.148 × 0.64 = 0.0947, using the newer Γ from Wendt (AAPM 2020).',
  petBodyAbsorption:
    'Fraction of the emission absorbed in the patient’s body, for PET nuclides other than F-18 (TG-108: 0.36). Their patient dose-rate constant is Γ × (1 − this value).',
  petVoidFraction:
    'Fraction of activity still in the patient after voiding (TG-108: 0.85). Applied when a PET source is marked as voided.',
  nmBasis:
    'Which transmission data the NM calculation uses: the CNSC first/second TVLs for all nuclides (REGDOC-2.5.6 Eq. 1), or Monte Carlo Archer fits (Oumano et al. 2025) where they exist.',
} as const;

export type TipId = keyof typeof TIPS;
