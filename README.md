# ShieldPlan — X-ray, PET and nuclear medicine shielding design (NCRP 147 radiographic, fluoroscopy, R&F, angiography, CT, dental, CBCT, bone densitometry (DXA), mammography/DBT; AAPM TG-108 PET/CT; nuclear medicine per CNSC REGDOC-2.5.6)

A browser app for structural shielding design of radiographic, fluoroscopy, rad/fluoro (R&F), cardiac angiography
and peripheral angiography rooms, using the
methods of NCRP Report No. 147. It has no server. Every project autosaves in the browser's
project library (Projects: open, new, duplicate, delete) and can be exported to or imported from a
`.shieldplan.json` file that includes the images. Undo/redo: Ctrl+Z / Ctrl+Shift+Z (or Ctrl+Y).
In Chrome or Edge, Projects › Cloud folder links a folder synced by iCloud Drive, OneDrive, Dropbox or Google
Drive; every project is then also written there as a file (File System Access API), and files edited on another
computer can be loaded back.

Dental rooms use NCRP Report No. 145 Appendix F (exact method): per-unit kVp, waveform, workload (mA·min/week),
patient/receptor transmission and leakage rating; primary (intraoral, Table F.2 use factors), scatter (Eqs. F.12/F.13)
and leakage (Eq. F.15), with Table F.4a/F.4b fits. `src/__tests__/dental.test.ts` reproduces the Appendix F examples.

Dental / maxillofacial cone-beam CT (CBCT) rooms follow AAPM TG-261 (2023, Sec. 3) and HPA-RPD-065 (2010, Sec. 2), since
NCRP 145 and 147 predate CBCT: per protocol, the vendor's maximum scatter at 1 m per scan × scans/week, inverse-squared to each
barrier, secondary only (the detector intercepts the primary). Without vendor data, HPA-RPD-065 suggests 40 µGy/scan at 120 kV
(20 scans/wk private practice, 50 hospital). Transmission defaults to the NCRP 147 120 kVp CT secondary fits, which reproduce the
lead thicknesses of HPA-RPD-065 Table 1 within 0.1 mm (concrete 15–20 mm thicker, i.e. conservative); see
`src/__tests__/cbct.test.ts`. Vendor isodose plots can also be digitized as a scatter-map source. Not yet modeled: DAP/KAP-based
scatter estimates, and direction-dependent (out-of-plane) scatter for floors and ceilings other than through an elevation scatter map.

PET and PET/CT facilities follow AAPM TG-108 (Madsen et al., Med Phys 2006;33:4–15). The injected patient is the source, so each
place a patient stays after injection is a source: uptake room(s), the scanner, and any post-scan waiting area. Weekly dose at 1 m =
Γp × patients/week × activity × e^(−0.693 t_delay/T½) × t × R_t (Eq. 1), × 0.85 after voiding, with Γp = 0.0947 µSv·m²/MBq·h for F-18
(the newer 0.148 used by Wendt, AAPM 2020, with TG-108's body absorption 0.36; TG-108's own 0.143 / 0.092 rest on the superseded
ANSI/ANS-6.1.1-1991; other nuclides Γ × 0.64; unattenuated syringes/vials Γ). Presets: uptake (t_delay 0, t = t_U),
scanner (t_delay = t_U, t = t_I, voided), post-scan waiting, Rb-82 cardiac. Transmission uses the TG-108 Table V fits to 511 keV
broad-beam data (lead, concrete, iron → steel); other materials can't be solved for and aren't credited as existing layers. No gantry
credit by default (optional per source). P = 0.02 / 0.1 mSv per week, and uncontrolled barriers are also checked against 0.02 mSv in
any one hour (Fla. Admin. Code 64E-5.312(1)(c), the same limit as 10 CFR 20.1301(a)(2)). A PET/CT's CT is added as a CT source and summed with its own fits. Nuclides with photons
above 511 keV (Ga-68, Cu-64, Rb-82, I-124, Zr-89) are solved only with their own broad-beam TVL₁ / TVL₂ (CNSC Radionuclide
Information Booklet, Jan. 2023 v7.1, preloaded and editable in Project › Data tables); a material with no TVLs is blocked.
Zr-89's half-life and Γ also come from the RIB (it is not in TG-108). `src/__tests__/pet.test.ts` reproduces TG-108 Examples 1–7, Table VII and
the Table IV/V transmission data; the comments there note where the report's printed values depart from its own equations
(Table VII omits the voiding factor; Example 4's concrete is Example 5's; Example 7's 3.9 cm lead should be 4.2 cm).

Sm-153 and Xe-133 (not in the CNSC RIB) use Smith & Stabin, Health Phys 2012 (corrected Table 1, github.com/davidssmith/erc):
lead HVL/QVL/TVL/CVL/MVL interpolated log-linearly, and Γ = the exposure-rate constant as air kerma × 1.4 (derived: the largest
RIB-effective / Smith & Stabin air-kerma ratio among the RIB nuclides is 1.37, Tl-201). Steel and concrete are blocked for them.

Shared occupied point: barriers given the same "shared occupied point" name face one place, so their doses add there and
together meet one design goal, Σ T_i·D_i(x_i) ≤ P (TG-108; Wendt, AAPM 2020, dose budgeting). The goal is split so the total
weight of shielding is least (equal dose reduction per unit areal density across barriers); each barrier is then solved for its
share, and the worst hour is checked with all the barriers' hours added. An error in any of the barriers blocks the others.
Bone densitometry (DXA / DEXA) rooms follow NCRP 147 Sec. 5.7: the pencil or fan beam is intercepted by the detector, so only
patient scatter counts. Weekly kerma at 1 m = the manufacturer's scattered air-kerma rate at 1 m × beam-on time per week (exams/week ×
scan time), inverse-squared to each barrier. Presets: fan beam 0.04 mGy/h and pencil beam 0.002 mGy/h at 1 m (NCRP 147), and Hologic
Horizon (< 0.01 mGy/h at 2 m, Technical Specifications MAN-11124). No attenuation data exist for these heavily filtered beams, so, as
NCRP 147 recommends, transmission uses the asymptotic HVL at the unit's highest kVp: the Table A.1 primary-beam fit taken to
B = e^(−αx) (wood keeps its full fit, which already lies above that). The Sources tab and the report state the weekly kerma at 1 m as a
percentage of the 0.02 mGy/wk design goal and the distance beyond which no shielding is needed; in most rooms none is
(NCRP 147 Sec. 2.2.9). `src/__tests__/dexa.test.ts` reproduces the Sec. 5.7 example (60 patients/week, spine + hip at 15 s each →
0.5 h, 0.02 mGy/wk at 1 m, no shielding).

General nuclear medicine (SPECT / gamma camera, injection, injected-patient waiting / uptake, thyroid uptake and therapy rooms;
Tc-99m, I-123, I-131, Tl-201, Ga-67, In-111, Lu-177) uses the same patient-source model with each nuclide's own data
(`src/nm.ts`). Weekly dose at 1 m = Γ × patients/week × activity × fraction remaining (excretion) × patient self-attenuation ×
e^(−0.693 t_delay/T½) × t × R_t, where Γ is the effective dose rate at 1 m of an unshielded point source from the CNSC Radionuclide
Information Booklet (2023; Ga-67 from the 2016 edition, since the 2023 one dropped it). Excretion and self-attenuation default to 1
(no credit, as in REGDOC-2.5.6 and Oumano et al.), and decay during the stay can be switched off to match hand calculations.
Transmission: by default the Booklet's broad-beam first/second TVLs for lead, steel and concrete (2.3 g/cm³), B = 10^(−x/TVL1) to
TVL1 then a decade per TVL2 (REGDOC-2.5.6 Eq. 1); optionally the Archer fits to Monte Carlo deep-dose-equivalent transmission of
Oumano et al., J Appl Clin Med Phys 2025;26:e70084 (Tc-99m, I-131, Lu-177; also gypsum and glass). The engine solves either model
(`TxFit` in `src/ncrp147.ts`). The 20 µSv-in-any-hour check applies as for PET. `src/__tests__/nm.test.ts` reproduces REGDOC-2.5.6
Appendix A Tables A4–A6 (Tc-99m department: every dose rate and the technologist, receptionist and physician annual doses), the
Oumano Lu-177 wall (120.3 µGy/week → 1.48 mm lead) and their Table 3 layers from their Table 2 fits.

The report includes a shielding plan per drawing (barriers colored by recommendation, with a legend; PNG download
for the architect) and editable construction notes (firm defaults can be saved). Concrete can be given an actual
density (light-weight 115 lb/ft³ etc.), scaled to the standard-weight fits by areal density.

## Workflow
1. **Add drawings:** drag and drop, browse, or paste PNG/JPG screenshots or PDF pages. Add as many as
   you need: floor plans, and elevations/sections for the rooms above and below.
2. **Set scale (C):** draw over a known dimension and type its length in any unit (`12' 6"`, `3.81 m`…).
3. **Sources tab:** place each exam position on each drawing: ● patient (scatter origin) and ▲ tube (focal spot, for primary).
   Pick the room type first; it sets up the typical sources:
   - Radiographic: Table (Rad Room floor/other) + Wall bucky (Rad Room chest bucky)
   - Fluoroscopy: Fluoro tube (Fluoroscopy tube, R&F room). It contributes secondary only, because NCRP 147 treats the
     primary as intercepted by the image receptor.
   - R&F: Fluoro tube + Rad tube (Rad tube, R&F room: Kp1 5.9, primary into the floor via the table bucky, U = 1)
   - Cardiac / peripheral / neuro angiography: C-arm (160 / 64 / 64 mA·min per patient). Secondary only, measured from the
     isocenter. Neuro uses the peripheral data, per the NCRP 147 footnote to Tables 4.7 and C.1.
   - Mammography / DBT: secondary only. The default source uses tomosynthesis data from Yang et al.: per-view
     scatter at 1 m and DBT transmission fits (J Radiol Prot 2017;37:230), and floor/ceiling per-patient values
     (Med Phys 2016;43:1096), with an editable exam mix. The NCRP 147 2D mammography distribution is also available.
     Barriers default to gypsum (walls), wood (doors) and concrete (floor/ceiling).
   - Bone densitometry (DXA): DXA unit with the scatter rate at 1 m, highest kVp, and exams/week × scan time. Secondary only.
   - Dental / maxillofacial CBCT: CBCT unit with one or more protocols (scans/week × vendor µGy per scan at 1 m).
     Secondary only. Dental rooms can also add a CBCT unit beside intraoral/panoramic units.
   - PET / PET-CT: Uptake room + PET scanner (AAPM TG-108); add post-scan waiting areas, more uptake rooms and the CT component.
   - Nuclear medicine: SPECT / gamma camera; add injection, waiting / uptake, thyroid uptake and Lu-177 therapy locations, PET
     locations and a SPECT/CT's CT component. Each source picks its nuclide, activity, time from administration and time there.
     Place the ● patient point where the patient sits or lies, about 1 m above the floor on elevations.
   - CT: CT gantry using the NCRP 147 DLP method (κ × DLP per head/body procedure, contrast factor), with
     transmission from the 120/140 kVp primary-beam fits.

   **Manufacturer scatter maps** (any source): add the vendor isodose plot as a drawing, set its type to
   "Scatter map", set its scale, mark the isocenter and table axis, and click contour points with their values.
   Each point becomes kerma-at-1 m for its direction (K·r²), interpolated by angle. Set the source's method to
   "Manufacturer scatter map(s)", assign maps with a weekly workload in the map's units, and place the source's
   isocenter (●) and table-axis (◆) points in the room. Each barrier uses the highest kerma along its line.
   Plan maps feed walls and elevation maps feed floors/ceilings; without a matching view, the map maximum is applied.
4. **Barrier lines:** in each barrier, click *Draw line* and trace the wall face (floor plan), or the floor of the room
   below/above (elevation). Distances from every source are then calculated and drawn automatically.
   If the elevation does not show the room below/above, enter the **floor-to-floor height** on the floor barrier
   (room below) or ceiling barrier (this room) and trace this room's floor instead; the source height above it (h)
   is then used: floor d = h + H − 1.7 m, ceiling d = H − h + 0.5 m. With no drawing at all, type h directly.
   You can also draw manual distances with **Measure (M)**. Lines snap to endpoints, source markers and other lines;
   hold Alt to stop snapping and Shift to keep lines straight.
5. **Barriers tab:** enter patients/week (N). Add walls, doors, floor and ceiling, then set the occupancy (T),
   controlled/uncontrolled, the material, any existing shielding, and the primary/secondary contributions.
   Each contribution uses one of your measured distances.
6. **Checklist tab:** a guided walk-through (setup → drawings → workload/sources → barriers → inputs →
   results → QA). Automatic items verify the project data; judgment items are ticked, marked N/A or accepted with a note.
   **Go →** jumps to the place to fix each item. The checklist is printed as a report appendix.
7. **Report:** recommendations, assumptions, annotated drawings, calculations and parameters.
   Use Print → Save as PDF.

Display units (ft-in, ft, in, m, cm, mm) can be switched at any time. Calculations are always in SI units.

## Calculation method
- Unshielded kerma/week: primary `Kp1·U·N/d²`, secondary `Ksec1·N/d²`.
- Archer transmission `B(x) = [(1+β/α)e^{αγx} − β/α]^{−1/γ}`. Preshielding is added as `x + x_pre`.
  Existing layers are credited as transmission factors.
- Barriers with several contributions (e.g. table scatter + wall-bucky primary + wall-bucky scatter) are
  solved numerically so that `T·ΣK_i(x) ≤ P`. Each source uses its own workload distribution and the room's N
  (or a per-source override).
- Distances: +0.3 m beyond walls. Floor: line on the floor below, −1.7 m. Ceiling: line on the floor above, +0.5 m
  (NCRP 147 Sec. 4.2). With a floor-to-floor height H: floor d = h + H − 1.7 m, ceiling d = H − h + 0.5 m, where h is the
  source height above this room's floor.
- Hourly limit: uncontrolled barriers are also checked against 0.02 mSv in any one hour (Fla. Admin. Code 64E-5.312(1)(c)),
  with no occupancy factor. X-ray sources use the busiest-hour share of the weekly workload (Barriers › Room workload,
  default 5%, twice the average hour of a 40-hour week) with air kerma taken as dose; PET/NM use the patient model. The
  check warns; it does not change the solved thickness.

## ⚠ Data verification
The built-in tables in `src/ncrp147.ts` and `src/kvpFits.ts` have been checked against NCRP Report No. 147:
design goals (Sec. 1.4), occupancy (Table 4.1), use factors (Table 4.4), Kp¹ (Table 4.5), preshielding (Table 4.6),
Ksec¹ (Table 4.7), fits by workload distribution (Tables B.1, C.1), fits by kVp (Tables A.1, C.1), CT secondary fits
(Figs. A.2, A.3) and the CT DLP method (Sec. 5.6, Table 5.2). They started from the user's `fitting_parameters.xlsx`;
where that file disagrees with the report, the report's value is used (`SPREADSHEET_CORRECTIONS`, checked by
`src/__tests__/data.test.ts`). `src/__tests__/ncrp147_examples.test.ts` reproduces the Section 5 worked examples.
Values NCRP 147 does not tabulate are derived and listed in `DERIVED_DEFAULTS`; DBT data come from Yang et al.
The qualified expert still signs off the tables per project (Project → Data tables); the report is marked DRAFT until then.

## Development
```bash
npm install
npm run dev     # local dev server
npm test        # calculation & unit tests
npm run build   # static site in dist/
npm run build:unm   # same app with University of New Mexico report branding, in dist-unm/
```
