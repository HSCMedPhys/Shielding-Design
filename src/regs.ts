// Regulatory citations for public dose limits (Florida Administrative Code Chapter 64E-5, DOH Bureau of Radiation Control).
// 64E-5.312(1)(a): 1 mSv (0.1 rem) TEDE in a year to individual members of the public.
// 64E-5.312(1)(c): 0.02 mSv (0.002 rem) in any one hour in any unrestricted area from external sources.
// 64E-5.313(2)(a): compliance may be shown by calculation for the individual likely to receive the highest dose.

export const ANNUAL_PUBLIC_CITE = 'Fla. Admin. Code 64E-5.312(1)(a)';
export const HOURLY_LIMIT_CITE = 'Fla. Admin. Code 64E-5.312(1)(c)';
export const PUBLIC_LIMITS_REFERENCE =
  'Florida Department of Health, Bureau of Radiation Control. Florida Administrative Code Chapter 64E-5, Control of Radiation Hazards: 64E-5.312, Dose Limits for Individual Members of the Public; 64E-5.313, Compliance with Dose Limits for Individual Members of the Public.';

/** Default share of the weekly x-ray workload delivered in the busiest hour, % (twice the average hour of a 40-hour week). */
export const DEFAULT_XRAY_BUSIEST_HOUR_PERCENT = 5;

/** A usable busiest-hour percentage: a number above 0 and at most 100. */
export function validPercent(x: number | null | undefined): x is number {
  return typeof x === 'number' && Number.isFinite(x) && x > 0 && x <= 100;
}
