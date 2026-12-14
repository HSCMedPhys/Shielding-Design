// NCRP 147 CT secondary-radiation method (Sec. 5.6), from dose-length product.
//   K_sec(1 m) per head scan = κ_head × DLP_head
//   K_sec(1 m) per body scan = κ_body × bodyFactor × DLP_body
//   × contrastFactor when contrast-enhanced repeats are included.
import type { CtParams } from './ncrp147';
import type { CtWorkload } from './types';

export interface CtWeekly {
  /** scatter air kerma at 1 m, mGy/week */
  kermaAt1m: number;
  scans: number;
  head: number;
  body: number;
  errors: string[];
  text: string;
}

export function ctWeeklyAt1m(w: CtWorkload | undefined, d: CtParams): CtWeekly {
  const errors: string[] = [];
  const nh = w?.headPerWeek ?? 0;
  const nb = w?.bodyPerWeek ?? 0;
  if (!w || (!(nh > 0) && !(nb > 0))) errors.push('Enter head and/or body CT procedures per week (Sources tab).');
  const dlpH = w?.dlpHead ?? d.dlpHead;
  const dlpB = w?.dlpBody ?? d.dlpBody;
  const cf = w?.contrast ? d.contrastFactor : 1;
  const head = d.kappaHead * dlpH * nh * cf;
  const body = d.kappaBody * d.bodyFactor * dlpB * nb * cf;
  const text =
    `${nh} head × ${dlpH} mGy·cm × ${d.kappaHead} cm⁻¹ + ${nb} body × ${dlpB} mGy·cm × ${d.kappaBody} cm⁻¹ × ${d.bodyFactor}` +
    (cf !== 1 ? `, × ${cf} contrast` : '') +
    ` = ${(head + body).toPrecision(3)} mGy/wk at 1 m`;
  return { kermaAt1m: head + body, scans: nh + nb, head, body, errors, text };
}
