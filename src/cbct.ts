// Dental / maxillofacial cone-beam CT (CBCT). NCRP 145 (2004) and NCRP 147 (2004) predate dental CBCT, so the
// method follows the published CBCT guidance, which applies the NCRP 147 approach to vendor scatter data:
//   AAPM TG-261 (2023), Sec. 3: obtain the scanner's scatter data from the vendor, the maximum foreseen workload
//     (patients per week per scan type) and a scale drawing; inverse-square the scatter to each barrier and
//     solve for transmission = design goal / (T × unshielded kerma), as in NCRP 147.
//   HPA-RPD-065 (Holroyd & Walker 2010), Sec. 2: the primary beam is fully intercepted by the detector, so only
//     scatter matters. Maximum horizontal scatter at 1 m from the centre of the unit is 2.3–40 µGy per scan
//     (80–120 kV); when the scanner is unknown assume 40 µGy per scan at 120 kV. Maximum likely workloads are
//     20 scans/week (private practice) and 50 scans/week (hospital).
// Weekly kerma at 1 m = Σ protocols (scans/week × µGy per scan at 1 m) × 10⁻³ mGy/µGy.
// Vendor isodose plots can be digitized instead (source method "map").

export interface CbctProtocol {
  id: string;
  name: string;
  scansPerWeek: number | null;
  /** maximum scatter air kerma at 1 m from the isocenter, µGy per scan (vendor data) */
  uGyPerScan: number | null;
}

export interface CbctWorkload {
  protocols: CbctProtocol[];
}

/** HPA-RPD-065 Sec. 2.1 / 2.3 defaults for an unknown scanner. */
export const HPA_UNKNOWN_SCANNER = { uGyPerScan: 40, kvp: 120 } as const;
export const HPA_WORKLOADS = [
  { label: 'Private practice (HPA-RPD-065: 20 scans/wk)', scansPerWeek: 20 },
  { label: 'Hospital (HPA-RPD-065: 50 scans/wk)', scansPerWeek: 50 },
] as const;

export interface CbctWeekly {
  /** scatter air kerma at 1 m, mGy/week */
  kermaAt1m: number;
  scans: number;
  errors: string[];
  text: string;
}

export function cbctWeeklyAt1m(w: CbctWorkload | undefined): CbctWeekly {
  const errors: string[] = [];
  const rows = (w?.protocols ?? []).filter((r) => (r.scansPerWeek ?? 0) > 0);
  if (!rows.length) errors.push('Enter CBCT scans per week for at least one protocol (Sources tab).');
  for (const r of rows) if (!((r.uGyPerScan ?? 0) > 0)) errors.push(`Enter the scatter at 1 m (µGy per scan) for “${r.name || 'protocol'}”.`);
  const ok = rows.filter((r) => (r.uGyPerScan ?? 0) > 0);
  const kermaAt1m = ok.reduce((s, r) => s + r.scansPerWeek! * r.uGyPerScan!, 0) / 1000;
  const scans = rows.reduce((s, r) => s + r.scansPerWeek!, 0);
  const text =
    ok.map((r) => `${r.scansPerWeek} × ${r.uGyPerScan} µGy`).join(' + ') + ` = ${+kermaAt1m.toPrecision(3)} mGy/wk at 1 m (${scans} scans/wk)`;
  return { kermaAt1m, scans, errors, text };
}
