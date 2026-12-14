import { describe, expect, it } from 'vitest';
import { computeBarrier } from '../calc';
import { closestPointOnSegment } from '../geometry';
import { defaultSources, newBarrier, newProject } from '../project';
import { snapPoint, snapTargets } from '../snap';
import type { PlanImage, Project } from '../types';

describe('geometry', () => {
  it('closest point clamps to the segment', () => {
    expect(closestPointOnSegment({ x: 5, y: 5 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toEqual({ x: 5, y: 0 });
    expect(closestPointOnSegment({ x: -5, y: 5 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toEqual({ x: 0, y: 0 });
  });
});

/** Plan: 100 px = 1 m. Wall bucky on the north wall (y=50 px); table 2.5 m south of the wall. */
function room(): Project {
  const p = newProject();
  p.patientsPerWeek = 120;
  const img: PlanImage = {
    id: 'plan', name: 'plan', kind: 'plan', src: '', width: 800, height: 600,
    scale: { p1: { x: 0, y: 550 }, p2: { x: 100, y: 550 }, lengthM: 1 },
  };
  p.images = [img];
  p.sources = defaultSources();
  const [table, bucky] = p.sources;
  table.points = [{ imageId: 'plan', role: 'patient', p: { x: 300, y: 300 } }];
  bucky.points = [
    { imageId: 'plan', role: 'patient', p: { x: 300, y: 100 } }, // 0.5 m from wall
    { imageId: 'plan', role: 'tube', p: { x: 300, y: 283 } }, // 1.83 m (72") SID
  ];
  return p;
}

describe('table scatter + wall-bucky primary & scatter on one barrier', () => {
  it('auto distances use the right source points and all contributions are summed', () => {
    const p = room();
    const b = newBarrier('chestWall', 1, p.sources);
    b.geometry = { imageId: 'plan', p1: { x: 0, y: 50 }, p2: { x: 800, y: 50 } };
    p.barriers = [b];
    const r = computeBarrier(b, p);
    expect(r.ok).toBe(true);
    expect(r.contributions.map((c) => c.contribution.label)).toEqual([
      'Primary – chest bucky (Wall bucky)',
      'Secondary – Table',
      'Secondary – Wall bucky',
    ]);
    const [pri, secTable, secBucky] = r.contributions;
    // primary from tube (1.83 m + 0.3), secondaries from patient points (+0.3)
    expect(pri.distanceM).toBeCloseTo(2.33 + 0.3, 9);
    expect(secTable.distanceM).toBeCloseTo(2.5 + 0.3, 9);
    expect(secBucky.distanceM).toBeCloseTo(0.5 + 0.3, 9);
    // distributions come from the sources
    const D = p.data.distributions;
    expect(pri.contribution.distribution).toBe('rad_chest_bucky');
    expect(secTable.contribution.distribution).toBe('rad_floor_other');
    const N = 120;
    expect(pri.unshieldedKerma).toBeCloseTo((D.rad_chest_bucky.kp1! * 1 * N) / 2.63 ** 2, 9);
    expect(secTable.unshieldedKerma).toBeCloseTo((D.rad_floor_other.ksecSide! * N) / 2.8 ** 2, 9);
    expect(secBucky.unshieldedKerma).toBeCloseTo((D.rad_chest_bucky.ksecSide! * N) / 0.8 ** 2, 9);
    expect(r.totalUnshielded).toBeCloseTo(pri.unshieldedKerma! + secTable.unshieldedKerma! + secBucky.unshieldedKerma!, 9);
    // wall-bucky patient scatter only reaches the wall outside the primary beam (NCRP 147 Sec. 5.3.3):
    // two zones, each brought to at most P/T, the governing one exactly
    expect(secBucky.contribution.outsidePrimary).toBe(true);
    expect(r.zones).not.toBeNull();
    const primaryZone = pri.shieldedKerma! + secTable.shieldedKerma!;
    const secondaryZone = secTable.shieldedKerma! + secBucky.shieldedKerma!;
    expect(Math.max(primaryZone, secondaryZone) * r.T).toBeCloseTo(r.P, 9);
    expect(Math.min(primaryZone, secondaryZone) * r.T).toBeLessThanOrEqual(r.P);
  });

  it('floor: line on floor below minus 1.7 m', () => {
    const p = room();
    const elev: PlanImage = {
      id: 'elev', name: 'elev', kind: 'elevation', src: '', width: 800, height: 800,
      scale: { p1: { x: 0, y: 0 }, p2: { x: 100, y: 0 }, lengthM: 1 },
    };
    p.images.push(elev);
    // table patient at y=300; floor of the room below drawn at y=700 -> 4.0 m drawn, minus 1.7 m
    p.sources[0].points.push({ imageId: 'elev', role: 'patient', p: { x: 300, y: 300 } });
    const b = newBarrier('floor', 1, p.sources);
    b.geometry = { imageId: 'elev', p1: { x: 0, y: 700 }, p2: { x: 800, y: 700 } };
    p.barriers = [b];
    const r = computeBarrier(b, p);
    const secTable = r.contributions.find((c) => c.contribution.label === 'Secondary – Table')!;
    expect(secTable.distanceM).toBeCloseTo(4 - 1.7, 9);
    // wall bucky isn't placed on the elevation -> clear error
    const secBucky = r.contributions.find((c) => c.contribution.label === 'Secondary – Wall bucky')!;
    expect(secBucky.errors.join()).toMatch(/Place "Wall bucky" on drawing "elev"/);
  });

  it('source N override is used', () => {
    const p = room();
    p.sources[0].NOverride = 30;
    const b = newBarrier('secondaryWall', 1, p.sources);
    b.geometry = { imageId: 'plan', p1: { x: 0, y: 50 }, p2: { x: 800, y: 50 } };
    p.barriers = [b];
    const r = computeBarrier(b, p);
    expect(r.contributions[0].N).toBe(30);
    expect(r.contributions[1].N).toBe(120);
  });
});

describe('snapping', () => {
  const p = room();
  p.measurements = [{ id: 'm1', imageId: 'plan', name: 'd', p1: { x: 10, y: 10 }, p2: { x: 210, y: 10 }, color: '#000' }];
  const t = snapTargets(p, 'plan');
  it('snaps to nearby endpoint', () => {
    expect(snapPoint({ x: 13, y: 12 }, t, 10)).toEqual({ p: { x: 10, y: 10 }, kind: 'point' });
  });
  it('snaps to source marker', () => {
    expect(snapPoint({ x: 304, y: 297 }, t, 10).p).toEqual({ x: 300, y: 300 });
  });
  it('snaps onto a line when no endpoint is near', () => {
    expect(snapPoint({ x: 100, y: 14 }, t, 10)).toEqual({ p: { x: 100, y: 10 }, kind: 'line' });
  });
  it('ignores the item being edited and far points', () => {
    expect(snapPoint({ x: 13, y: 12 }, t, 10, 'm:m1').kind).toBeNull();
    expect(snapPoint({ x: 500, y: 500 }, t, 10).kind).toBeNull();
  });
});
