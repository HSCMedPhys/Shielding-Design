import { describe, expect, it } from 'vitest';
import { computeBarrier } from '../calc';
import { evaluateChecklist } from '../checklist';
import { storyDistance, storyHeight } from '../geometry';
import { defaultSources, newBarrier, newProject } from '../project';
import type { Barrier, Project } from '../types';

/**
 * Floor-to-floor ("story") heights for floor and ceiling barriers (NCRP 147 Sec. 4.2):
 * the occupied point is 1.7 m above the floor of the room below and 0.5 m above the floor of the room above.
 * With the source h above this room's floor:
 *   floor:   d = h + H_below − 1.7 m
 *   ceiling: d = H_this − h + 0.5 m
 * The numbers below use the AAPM TG-108 Fig. 5 geometry (4.3 m floor-to-floor, source 1 m above the floor),
 * which gives 3.6 m to the room below and 3.8 m to the room above (TG-108 Examples 5 and 4).
 */

const H = 4.3;
const h = 1;

function radRoom(): Project {
  const p = newProject();
  p.roomType = 'rad';
  p.patientsPerWeek = 125;
  // elevation, 100 px = 1 m; this room's floor at y = 500; patient (and tube) 1 m above it
  p.images = [
    { id: 'elev', name: 'elev', kind: 'elevation', src: '', width: 1000, height: 1000, scale: { p1: { x: 0, y: 0 }, p2: { x: 100, y: 0 }, lengthM: 1 } },
  ];
  p.sources = defaultSources('rad');
  for (const s of p.sources)
    s.points = [
      { imageId: 'elev', role: 'patient', p: { x: 400, y: 500 - h * 100 } },
      { imageId: 'elev', role: 'tube', p: { x: 400, y: 500 - h * 100 } },
    ];
  return p;
}

function barrier(p: Project, t: 'floor' | 'ceiling', story: number | null): Barrier {
  const b = newBarrier(t, 1, p.sources);
  b.storyHeightM = story;
  b.geometry = { imageId: 'elev', p1: { x: 0, y: 500 }, p2: { x: 1000, y: 500 } }; // THIS room's floor
  p.barriers = [b];
  return b;
}

describe('floor-to-floor height for floor/ceiling barriers', () => {
  it('storyDistance: floor h + H, ceiling H − h', () => {
    const p = radRoom();
    expect(storyDistance(barrier(p, 'floor', H), h)).toEqual({ valueM: 5.3 });
    expect((storyDistance(barrier(p, 'ceiling', H), h) as { valueM: number }).valueM).toBeCloseTo(3.3, 12);
    expect(storyDistance(barrier(p, 'ceiling', H), 4.3)).toHaveProperty('error');
    expect(storyDistance(barrier(p, 'floor', null), h)).toEqual({ valueM: 1 });
  });

  it('only floors and ceilings use it', () => {
    const p = radRoom();
    const w = newBarrier('secondaryWall', 1, p.sources);
    w.storyHeightM = 4.3;
    expect(storyHeight(w)).toBeNull();
    expect(storyHeight({ ...w, location: 'floor' })).toBe(4.3);
    expect(storyHeight({ ...w, location: 'floor', storyHeightM: 0 })).toBeNull();
  });

  it('floor, automatic: line on this floor, d = h + H − 1.7 = 3.6 m for every contribution', () => {
    const p = radRoom();
    const b = barrier(p, 'floor', H);
    const r = computeBarrier(b, p);
    expect(r.ok).toBe(true);
    for (const c of r.contributions) {
      expect(c.sourceHeightM).toBeCloseTo(h, 9);
      expect(c.baseDistanceM).toBeCloseTo(h + H, 9);
      expect(c.distanceM).toBeCloseTo(3.6, 9);
      // the distance is drawn to the floor of the room below (H under this floor)
      expect(c.auto!.to.y).toBeCloseTo(500 + H * 100, 6);
    }
  });

  it('ceiling, automatic: line on this floor, d = H − h + 0.5 = 3.8 m', () => {
    const p = radRoom();
    const b = barrier(p, 'ceiling', H);
    const r = computeBarrier(b, p);
    expect(r.ok).toBe(true);
    for (const c of r.contributions) {
      expect(c.sourceHeightM).toBeCloseTo(h, 9);
      expect(c.baseDistanceM).toBeCloseTo(H - h, 9);
      expect(c.distanceM).toBeCloseTo(3.8, 9);
      expect(c.auto!.to.y).toBeCloseTo(500 - H * 100, 6);
    }
  });

  it('the shifted line does not depend on which way the line was drawn', () => {
    const p = radRoom();
    const b = barrier(p, 'floor', H);
    b.geometry = { imageId: 'elev', p1: { x: 1000, y: 500 }, p2: { x: 0, y: 500 } };
    expect(computeBarrier(b, p).contributions[0].distanceM).toBeCloseTo(3.6, 9);
  });

  it('same result as drawing the line on the floor of the room below (original method)', () => {
    const a = radRoom();
    const withStory = computeBarrier(barrier(a, 'floor', H), a);
    const o = radRoom();
    const b = barrier(o, 'floor', null);
    b.geometry = { imageId: 'elev', p1: { x: 0, y: 930 }, p2: { x: 1000, y: 930 } }; // floor below drawn directly
    const original = computeBarrier(b, o);
    expect(withStory.requiredMm).toBeCloseTo(original.requiredMm!, 9);
    withStory.contributions.forEach((c, i) => expect(c.distanceM).toBeCloseTo(original.contributions[i].distanceM!, 9));
  });

  it('manual / measured values are the source height above the floor', () => {
    const p = radRoom();
    const f = barrier(p, 'floor', H);
    f.contributions.forEach((c) => (c.distance = { mode: 'manual', valueM: h, offsetM: -1.7 }));
    const rf = computeBarrier(f, p);
    expect(rf.contributions.map((c) => +c.distanceM!.toFixed(9))).toEqual(f.contributions.map(() => 3.6));
    expect(rf.contributions[0].sourceHeightM).toBe(h);

    const c = barrier(p, 'ceiling', H);
    p.measurements = [{ id: 'm', imageId: 'elev', name: 'patient height', p1: { x: 0, y: 0 }, p2: { x: 0, y: 100 }, color: '#000' }];
    c.contributions.forEach((x) => (x.distance = { mode: 'measurement', measurementId: 'm', offsetM: 0.5 }));
    const rc = computeBarrier(c, p);
    rc.contributions.forEach((x) => expect(x.distanceM).toBeCloseTo(3.8, 9));
  });

  it('ceiling: a source at or above the floor-to-floor height is an error', () => {
    const p = radRoom();
    const c = barrier(p, 'ceiling', 0.8);
    const r = computeBarrier(c, p);
    expect(r.ok).toBe(false);
    expect(r.contributions[0].errors.join()).toMatch(/not below the floor-to-floor height/);
  });

  it('blank height keeps the original behaviour', () => {
    const p = radRoom();
    const b = barrier(p, 'floor', null);
    // line on this floor without a story height: distance is just h − 1.7 → not positive
    expect(computeBarrier(b, p).contributions[0].errors.join()).toMatch(/greater than zero/);
  });

  it('checklist: floor-to-floor heights stand in for an elevation drawing', () => {
    const p = radRoom();
    p.images = [];
    const b = barrier(p, 'floor', null);
    b.geometry = null;
    expect(evaluateChecklist(p).find((x) => x.item.id === 'elevation')?.auto?.status).toBe('warn');
    b.storyHeightM = H;
    expect(evaluateChecklist(p).find((x) => x.item.id === 'elevation')?.auto?.status).toBe('pass');
  });
});

describe('floor-to-floor height with PET sources (TG-108 Examples 4 and 5)', () => {
  // Entering the source height (1 m) with a 4.3 m floor-to-floor height must give the same distances the PET tests
  // reach by typing h + H and H − h directly: 3.6 m to the room below, 3.8 m to the room above.
  it('typed source height becomes h + H − 1.7 (floor) and H − h + 0.5 (ceiling)', async () => {
    const { newPetSource } = await import('../project');
    for (const [loc, offset, d] of [
      ['floor', -1.7, 3.6],
      ['ceiling', 0.5, 3.8],
    ] as const) {
      const p = newProject();
      p.roomType = 'pet';
      p.patientsPerWeek = 40;
      const s = newPetSource('uptake', 0);
      p.sources = [s];
      const b = newBarrier(loc, 1, p.sources);
      b.storyHeightM = H;
      b.contributions = [
        { ...b.contributions[0], sourceId: s.id, distance: { mode: 'manual', valueM: h, offsetM: offset } },
      ];
      p.barriers = [b];
      const r = computeBarrier(b, p);
      expect(r.contributions[0].errors).toEqual([]);
      expect(r.contributions[0].sourceHeightM).toBe(h);
      expect(r.contributions[0].distanceM).toBeCloseTo(d, 10);
    }
  });
});
