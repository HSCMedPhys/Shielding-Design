import { describe, expect, it } from 'vitest';
import { computeBarrier } from '../calc';
import { evaluateChecklist } from '../checklist';
import { availableTemplates, defaultSources, newBarrier, newProject } from '../project';
import { normalize } from '../storage';
import type { Project, RoomType } from '../types';

function room(t: RoomType): Project {
  const p = newProject();
  p.roomType = t;
  p.patientsPerWeek = 40;
  p.images = [
    { id: 'plan', name: 'plan', kind: 'plan', src: '', width: 800, height: 600, scale: { p1: { x: 0, y: 0 }, p2: { x: 100, y: 0 }, lengthM: 1 } },
  ];
  p.sources = defaultSources(t);
  // patient on table at (300,300); rad tube (R&F) focal spot above the same point
  for (const s of p.sources) s.points = [{ imageId: 'plan', role: 'patient', p: { x: 300, y: 300 } }];
  return p;
}

describe('room types', () => {
  it('default sources per room type', () => {
    expect(defaultSources('rad').map((s) => s.distribution)).toEqual(['rad_floor_other', 'rad_chest_bucky']);
    expect(defaultSources('fluoro').map((s) => s.distribution)).toEqual(['fluoro_rf']);
    expect(defaultSources('rf').map((s) => s.distribution)).toEqual(['fluoro_rf', 'rad_rf']);
  });

  it('fluoro room: no primary anywhere, wall-bucky templates hidden', () => {
    const p = room('fluoro');
    const ids = availableTemplates(p.sources).map((t) => t.id);
    expect(ids).not.toContain('chestWall');
    expect(ids).not.toContain('crossTableWall');
    const floor = newBarrier('floor', 1, p.sources);
    expect(floor.contributions.map((c) => c.kind)).toEqual(['secondary']);
    expect(floor.contributions[0].scatter).toBe('fwdBack');
  });

  it('fluoro wall: secondary from fluoro tube with NCRP Ksec 0.32 at 13 mA·min/patient', () => {
    const p = room('fluoro');
    const b = newBarrier('secondaryWall', 1, p.sources);
    b.geometry = { imageId: 'plan', p1: { x: 0, y: 50 }, p2: { x: 800, y: 50 } };
    p.barriers = [b];
    const r = computeBarrier(b, p);
    expect(r.ok).toBe(true);
    expect(r.contributions[0].K1).toBe(0.32);
    expect(r.contributions[0].distanceM).toBeCloseTo(2.5 + 0.3, 9);
    expect(r.totalUnshielded).toBeCloseTo((0.32 * 40) / 2.8 ** 2, 9);
  });

  it('R&F floor: rad tube primary (Kp1 5.9, U 1, bucky) + secondary from both tubes, summed', () => {
    const p = room('rf');
    const floor = newBarrier('floor', 1, p.sources);
    expect(floor.contributions.map((c) => c.label)).toEqual([
      'Primary – R&F rad tube (floor) (Rad tube)',
      'Secondary – Fluoro tube',
      'Secondary – Rad tube',
    ]);
    const pri = floor.contributions[0];
    expect([pri.distribution, pri.U, pri.preshield]).toEqual(['rad_rf', 1, 'bucky']);
    floor.contributions.forEach((c) => (c.distance = { mode: 'manual', valueM: 4, offsetM: -1.7 }));
    p.barriers = [floor];
    const r = computeBarrier(floor, p);
    expect(r.ok).toBe(true);
    const d2 = 2.3 ** 2;
    expect(r.contributions[0].unshieldedKerma).toBeCloseTo((5.9 * 1 * 40) / d2, 9);
    expect(r.contributions[1].unshieldedKerma).toBeCloseTo((0.46 * 40) / d2, 9);
    expect(r.contributions[2].unshieldedKerma).toBeCloseTo((0.04 * 40) / d2, 9);
    expect(r.contributions.reduce((s, c) => s + c.shieldedKerma!, 0) * r.T).toBeCloseTo(r.P, 9);
  });

  it('checklist flags a fluoro tube used as primary', () => {
    const p = room('fluoro');
    const b = newBarrier('secondaryWall', 1, p.sources);
    b.contributions[0].kind = 'primary';
    p.barriers = [b];
    const item = evaluateChecklist(p).find((e) => e.item.id === 'primaryBarriers')!;
    expect(item.outcome).toBe('warn');
    expect(item.auto?.detail).toMatch(/secondary only/);
    expect(evaluateChecklist(p).some((e) => e.item.id === 'fluoroWorkload')).toBe(true);
  });

  it('older project files gain the new distributions and default to a rad room', () => {
    const old = JSON.parse(JSON.stringify(newProject()));
    delete old.roomType;
    delete old.data.distributions.fluoro_rf;
    delete old.data.distributions.rad_rf;
    const p = normalize(old);
    expect(p.roomType).toBe('rad');
    expect(p.data.distributions.fluoro_rf.ksecSide).toBe(0.32);
    expect(p.data.distributions.rad_rf.kp1).toBe(5.9);
  });
});

describe('R&F templates', () => {
  it('no cross-table template for the R&F rad tube (no NCRP use factor for it)', () => {
    const ids = availableTemplates(defaultSources('rf')).map((t) => t.id);
    expect(ids).not.toContain('crossTableWall');
    expect(ids).toContain('floor');
  });
});

describe('angiography rooms', () => {
  it('default sources', () => {
    expect(defaultSources('cardiac').map((s) => [s.name, s.distribution])).toEqual([['C-arm', 'cardiac_angio']]);
    expect(defaultSources('peripheral').map((s) => [s.name, s.distribution])).toEqual([['C-arm', 'periph_angio']]);
  });

  it('cardiac lab: secondary only; wall and floor use Ksec 2.7 side / 3.8 fwd-back', () => {
    const p = room('cardiac');
    p.patientsPerWeek = 25;
    expect(availableTemplates(p.sources).map((t) => t.id)).not.toContain('chestWall');
    const wall = newBarrier('secondaryWall', 1, p.sources);
    wall.geometry = { imageId: 'plan', p1: { x: 0, y: 50 }, p2: { x: 800, y: 50 } };
    const floor = newBarrier('floor', 1, p.sources);
    expect(floor.contributions.map((c) => c.kind)).toEqual(['secondary']);
    floor.contributions[0].distance = { mode: 'manual', valueM: 4, offsetM: -1.7 };
    p.barriers = [wall, floor];
    const rw = computeBarrier(wall, p);
    const rf = computeBarrier(floor, p);
    expect(rw.totalUnshielded).toBeCloseTo((2.7 * 25) / 2.8 ** 2, 9);
    expect(rf.totalUnshielded).toBeCloseTo((3.8 * 25) / 2.3 ** 2, 9);
    // more lead than the same wall in a fluoro room (8.4x the scatter -> ~1.9x the lead; thickness grows ~logarithmically)
    const pf = room('fluoro');
    pf.patientsPerWeek = 25;
    const wf = newBarrier('secondaryWall', 1, pf.sources);
    wf.geometry = wall.geometry;
    pf.barriers = [wf];
    expect(rw.requiredMm! / computeBarrier(wf, pf).requiredMm!).toBeGreaterThan(1.5);
  });

  it('primary from an angio source is an error with a clear message', () => {
    const p = room('peripheral');
    const b = newBarrier('secondaryWall', 1, p.sources);
    b.contributions[0].kind = 'primary';
    b.contributions[0].distance = { mode: 'manual', valueM: 3, offsetM: 0.3 };
    p.barriers = [b];
    const r = computeBarrier(b, p);
    expect(r.ok).toBe(false);
    expect(r.contributions[0].errors.join()).toMatch(/intercepted by the image receptor/);
  });

  it('checklist shows angio items', () => {
    const p = room('cardiac');
    const ids = evaluateChecklist(p).map((e) => e.item.id);
    expect(ids).toEqual(expect.arrayContaining(['angioWorkload', 'angioGeometry', 'inRoomStaff']));
    expect(ids).not.toContain('fluoroWorkload');
  });
});

describe('neuroangiography room', () => {
  it('C-arm source with peripheral-angio values; secondary only', () => {
    const p = room('neuro');
    p.patientsPerWeek = 20;
    expect(p.sources.map((s) => s.distribution)).toEqual(['neuro_angio']);
    const wall = newBarrier('secondaryWall', 1, p.sources);
    wall.geometry = { imageId: 'plan', p1: { x: 0, y: 50 }, p2: { x: 800, y: 50 } };
    p.barriers = [wall];
    const r = computeBarrier(wall, p);
    expect(r.contributions[0].K1).toBe(0.66);
    expect(r.totalUnshielded).toBeCloseTo((0.66 * 20) / 2.8 ** 2, 9);
    expect(evaluateChecklist(p).map((e) => e.item.id)).toEqual(expect.arrayContaining(['angioWorkload', 'angioGeometry']));
  });
});
