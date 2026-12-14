import { describe, expect, it } from 'vitest';
import { computeBarrier } from '../calc';
import { ctWeeklyAt1m } from '../ct';
import { newBarrier, newProject, newSource, uid } from '../project';
import { mapProfile, profileAt } from '../scatterMap';
import type { PlanImage, Project, ScatterMapData } from '../types';

const DEG = Math.PI / 180;

/** scatter map image: 100 px = 1 m, isocenter at (500,500), table axis pointing +x */
function mapImage(points: { angDeg: number; rM: number; value: number }[], extra: Partial<ScatterMapData> = {}): PlanImage {
  return {
    id: 'map',
    name: 'Vendor plan map',
    kind: 'scatter',
    src: '',
    width: 1000,
    height: 1000,
    scale: { p1: { x: 0, y: 0 }, p2: { x: 100, y: 0 }, lengthM: 1 },
    scatter: {
      view: 'plan',
      origin: { x: 500, y: 500 },
      axisEnd: { x: 600, y: 500 },
      valueUnit: 'µGy',
      perUnit: 'per scan',
      mirrorLR: false,
      mirrorFB: false,
      points: points.map((q) => ({
        id: uid(),
        p: { x: 500 + q.rM * 100 * Math.cos(q.angDeg * DEG), y: 500 + q.rM * 100 * Math.sin(q.angDeg * DEG) },
        value: q.value,
      })),
      ...extra,
    },
  };
}

function ctRoom(map: PlanImage): Project {
  const p = newProject();
  p.roomType = 'ct';
  p.images = [
    { id: 'plan', name: 'plan', kind: 'plan', src: '', width: 2000, height: 2000, scale: { p1: { x: 0, y: 0 }, p2: { x: 100, y: 0 }, lengthM: 1 } },
    map,
  ];
  const s = newSource('CT gantry', 'rad_all', 0);
  s.method = 'map';
  s.maps = [{ imageId: 'map', perWeek: 100 }];
  s.transmission = { basis: 'kvpPrimary', kvp: 120 };
  // isocenter at (1000,1000), table axis toward +x on the room plan
  s.points = [
    { imageId: 'plan', role: 'patient', p: { x: 1000, y: 1000 } },
    { imageId: 'plan', role: 'axis', p: { x: 1100, y: 1000 } },
  ];
  p.sources = [s];
  return p;
}

describe('scatter map profile', () => {
  it('converts points to kerma at 1 m (K·r²) and interpolates by angle with wrap-around', () => {
    const prof = mapProfile(mapImage([
      { angDeg: 0, rM: 2, value: 10 }, // 10 µGy at 2 m -> 0.04 mGy at 1 m
      { angDeg: 90, rM: 1, value: 20 }, // 0.02
      { angDeg: 180, rM: 1, value: 20 },
      { angDeg: -90, rM: 1, value: 20 },
    ]));
    if ('error' in prof) throw new Error(prof.error);
    expect(profileAt(prof, 0)).toBeCloseTo(0.04, 12);
    expect(profileAt(prof, 45 * DEG)).toBeCloseTo(0.03, 12);
    expect(profileAt(prof, 135 * DEG)).toBeCloseTo(0.02, 12);
    expect(profileAt(prof, -45 * DEG)).toBeCloseTo(0.03, 12); // wrap segment
  });

  it('mirroring fills in the other side', () => {
    const prof = mapProfile(mapImage([{ angDeg: 30, rM: 1, value: 10 }, { angDeg: 120, rM: 1, value: 5 }], { mirrorLR: true }));
    if ('error' in prof) throw new Error(prof.error);
    expect(profileAt(prof, -30 * DEG)).toBeCloseTo(profileAt(prof, 30 * DEG), 12);
    expect(profileAt(prof, -120 * DEG)).toBeCloseTo(0.005, 12);
  });

  it('explains what is missing', () => {
    const img = mapImage([]);
    img.scatter!.origin = null;
    expect(mapProfile(img)).toEqual({ error: expect.stringMatching(/isocenter and table axis/) });
  });
});

describe('scatter-map source in a room', () => {
  it('isotropic map: governing point is the closest point; K = f/r² × workload', () => {
    const p = ctRoom(mapImage([0, 90, 180, 270].map((a) => ({ angDeg: a, rM: 1, value: 10 }))));
    const b = newBarrier('secondaryWall', 1, p.sources);
    b.geometry = { imageId: 'plan', p1: { x: 0, y: 750 }, p2: { x: 2000, y: 750 } }; // 2.5 m from isocenter
    p.barriers = [b];
    const r = computeBarrier(b, p);
    expect(r.ok).toBe(true);
    const c = r.contributions[0];
    expect(c.distanceM).toBeCloseTo(2.8, 6);
    expect(c.unshieldedKerma).toBeCloseTo((0.01 * 100) / 2.8 ** 2, 6);
    expect(c.auto!.to.x).toBeCloseTo(1000, 0);
    // transmission uses the 120 kVp primary-beam lead fit
    expect(c.fit).toEqual(p.data.kvpPrimary.find((k) => k.kvp === 120)!.fits.lead);
  });

  it('anisotropic map: governing point can be away from the closest point', () => {
    // strong scatter along the table axis (0°), weak at 90°
    const p = ctRoom(mapImage([
      { angDeg: 0, rM: 1, value: 100 },
      { angDeg: 90, rM: 1, value: 1 },
      { angDeg: 180, rM: 1, value: 100 },
      { angDeg: -90, rM: 1, value: 1 },
    ]));
    const b = newBarrier('secondaryWall', 1, p.sources);
    b.geometry = { imageId: 'plan', p1: { x: 0, y: 800 }, p2: { x: 2000, y: 800 } }; // wall 2 m "beside" the gantry
    p.barriers = [b];
    const c = computeBarrier(b, p).contributions[0];
    expect(Math.abs(c.auto!.to.x - 1000)).toBeGreaterThan(100); // not the perpendicular foot
    const closestK = (0.01 * 100) / (2 + 0.3) ** 2; // f(90°) = 0.001 mGy... at closest point
    expect(c.unshieldedKerma!).toBeGreaterThan(closestK);
  });

  it('elevation drawing without an elevation map uses the plan-map maximum, with a warning', () => {
    const p = ctRoom(mapImage([{ angDeg: 0, rM: 1, value: 40 }, { angDeg: 90, rM: 1, value: 10 }]));
    p.images.push({ id: 'elev', name: 'elev', kind: 'elevation', src: '', width: 2000, height: 2000, scale: { p1: { x: 0, y: 0 }, p2: { x: 100, y: 0 }, lengthM: 1 } });
    p.sources[0].points.push({ imageId: 'elev', role: 'patient', p: { x: 1000, y: 1000 } });
    const b = newBarrier('floor', 1, p.sources);
    b.geometry = { imageId: 'elev', p1: { x: 0, y: 1400 }, p2: { x: 2000, y: 1400 } }; // floor below drawn 4 m down
    p.barriers = [b];
    const r = computeBarrier(b, p);
    expect(r.contributions[0].unshieldedKerma).toBeCloseTo((0.04 * 100) / (4 - 1.7) ** 2, 6);
    expect(r.warnings.join()).toMatch(/No elevation scatter map/);
  });

  it('CT source cannot be primary', () => {
    const p = ctRoom(mapImage([{ angDeg: 0, rM: 1, value: 10 }]));
    const b = newBarrier('secondaryWall', 1, p.sources);
    b.contributions[0].kind = 'primary';
    p.barriers = [b];
    expect(computeBarrier(b, p).contributions[0].errors.join()).toMatch(/secondary radiation only/);
  });
});

describe('CT DLP method', () => {
  it('weekly scatter at 1 m from head/body procedures, DLP and contrast factor', () => {
    const d = newProject().data.ct;
    const w = ctWeeklyAt1m({ headPerWeek: 20, bodyPerWeek: 40, dlpHead: null, dlpBody: null, contrast: true }, d);
    expect(w.kermaAt1m).toBeCloseTo((9e-5 * 1200 * 20 + 3e-4 * 1.2 * 550 * 40) * 1.4, 9);
    const w2 = ctWeeklyAt1m({ headPerWeek: 20, bodyPerWeek: 0, dlpHead: 1000, dlpBody: null, contrast: false }, d);
    expect(w2.kermaAt1m).toBeCloseTo(9e-5 * 1000 * 20, 12);
  });

  it('CT source in a barrier', () => {
    const p = ctRoom(mapImage([]));
    const s = p.sources[0];
    s.method = 'ctDlp';
    s.ct = { headPerWeek: 20, bodyPerWeek: 40, dlpHead: null, dlpBody: null, contrast: true };
    const b = newBarrier('secondaryWall', 1, p.sources);
    b.geometry = { imageId: 'plan', p1: { x: 0, y: 650 }, p2: { x: 2000, y: 650 } }; // 3.5 m (+0.3)
    p.barriers = [b];
    const r = computeBarrier(b, p);
    expect(r.ok).toBe(true);
    expect(r.totalUnshielded).toBeCloseTo(14.112 / 3.8 ** 2, 9);
    expect(r.contributions[0].basis).toMatch(/DLP method/);
  });
});
