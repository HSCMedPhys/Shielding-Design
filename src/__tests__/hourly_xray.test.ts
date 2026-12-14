import { describe, expect, it } from 'vitest';
import { computeBarrier } from '../calc';
import { newBarrier, newProject } from '../project';
import { normalize } from '../storage';
import { DEFAULT_XRAY_BUSIEST_HOUR_PERCENT } from '../regs';
import type { Project } from '../types';

// Fla. Admin. Code 64E-5.312(1)(c): 0.02 mSv in any one hour in unrestricted areas, no occupancy factor.
function project(T: number, controlled = false, d = 3): Project {
  const p = newProject();
  p.patientsPerWeek = 100;
  const b = newBarrier('secondaryWall', 1);
  b.contributions[0].distance = { mode: 'manual', valueM: d, offsetM: 0 };
  b.T = T;
  b.controlled = controlled;
  p.barriers = [b];
  return p;
}

describe('x-ray 20 µSv-in-any-hour check', () => {
  it('defaults to 5% of the weekly workload, also for older project files', () => {
    expect(newProject().xrayBusiestHourPercent).toBe(DEFAULT_XRAY_BUSIEST_HOUR_PERCENT);
    const old = JSON.parse(JSON.stringify(newProject()));
    delete old.xrayBusiestHourPercent;
    expect(normalize(old).xrayBusiestHourPercent).toBe(5);
  });

  it('hour dose = weekly kerma × busiest-hour share, shielded like the week', () => {
    const p = project(1);
    const r = computeBarrier(p.barriers[0], p);
    expect(r.ok).toBe(true);
    expect(r.hour).toBeTruthy();
    expect(r.hour!.xray).toBe(true);
    expect(r.hour!.nuclear).toBe(false);
    expect(r.hour!.unshielded).toBeCloseTo(r.totalUnshielded! * 0.05, 12);
    // T = 1 and the weekly goal is met exactly: shielded week = P = 0.02 mGy, so the hour is 5% of that
    expect(r.hour!.shielded).toBeCloseTo(0.02 * 0.05, 9);
    expect(r.warnings.join(' ')).not.toMatch(/any one hour/);
  });

  it('warns for a low-occupancy uncontrolled area whose busiest hour exceeds 20 µSv', () => {
    // 1 m from the patient (3.4 mGy/wk unshielded), T = 1/40: the week behind the barrier is P/T = 0.8 mGy;
    // 5% of that is 40 µSv in the busiest hour
    const p = project(1 / 40, false, 1);
    const r = computeBarrier(p.barriers[0], p);
    expect(r.hour!.shielded).toBeCloseTo(0.8 * 0.05, 6);
    expect(r.warnings.join(' ')).toMatch(/X-ray: 40 µSv in the worst hour.*64E-5\.312\(1\)\(c\)/);
    // the check warns only; the solved thickness still comes from the weekly goal
    const q = project(1 / 40, false, 1);
    q.xrayBusiestHourPercent = 1;
    expect(computeBarrier(q.barriers[0], q).requiredMm).toBeCloseTo(r.requiredMm!, 9);
    expect(computeBarrier(q.barriers[0], q).warnings.join(' ')).not.toMatch(/any one hour/);
  });

  it('is not applied to controlled areas', () => {
    const p = project(1 / 40, true);
    expect(computeBarrier(p.barriers[0], p).warnings.join(' ')).not.toMatch(/any one hour/);
  });

  it('says the check was not done when the busiest-hour share is blank or impossible', () => {
    for (const v of [null, 0, -5, 150, NaN]) {
      const p = project(1 / 40);
      p.xrayBusiestHourPercent = v;
      const r = computeBarrier(p.barriers[0], p);
      expect(r.ok).toBe(true);
      expect(r.hour ?? null).toBeNull();
      expect(r.warnings.join(' ')).toMatch(/check \(Fla\. Admin\. Code 64E-5\.312\(1\)\(c\)\) not done/);
    }
  });
});
