import { describe, expect, it } from 'vitest';
import { evaluateChecklist, isComplete } from '../checklist';
import { defaultSources, newBarrier, newProject } from '../project';
import type { Project } from '../types';

const byId = (p: Project) => Object.fromEntries(evaluateChecklist(p).map((e) => [e.item.id, e]));

describe('design checklist', () => {
  it('new project: automatic items fail, manual items open, conditional items hidden', () => {
    const r = byId(newProject());
    expect(r.scaled.outcome).toBe('fail');
    expect(r.N.outcome).toBe('fail');
    expect(r.scaleCheck.outcome).toBe('open');
    expect(r.occupancy).toBeUndefined(); // only shown once barriers exist
    expect(r.existing).toBeUndefined();
  });

  it('manual check, N/A and warning acceptance', () => {
    const p = newProject();
    p.checklist = {
      scaleCheck: { checked: true, na: false, note: '' },
      floor: { checked: false, na: true, note: 'slab on grade' },
      ceiling: { checked: true, na: false, note: '' }, // checking a failing auto item does not pass it
    };
    const r = byId(p);
    expect(r.scaleCheck.outcome).toBe('done');
    expect(r.floor.outcome).toBe('na');
    expect(r.ceiling.outcome).toBe('fail');
    // walls < 4 is a warning that can be accepted
    p.barriers = [newBarrier('secondaryWall', 1, p.sources)];
    expect(byId(p).walls.outcome).toBe('warn');
    p.checklist.walls = { checked: true, na: false, note: 'room only has 3 walls' };
    expect(byId(p).walls.outcome).toBe('accepted');
    expect(isComplete('accepted')).toBe(true);
  });

  it('flags missing source markers, tube points and non-standard offsets', () => {
    const p = newProject();
    p.patientsPerWeek = 100;
    p.images = [{ id: 'plan', name: 'Plan', kind: 'plan', src: '', width: 100, height: 100, scale: { p1: { x: 0, y: 0 }, p2: { x: 10, y: 0 }, lengthM: 1 } }];
    p.sources = defaultSources();
    p.sources[0].points = [{ imageId: 'plan', role: 'patient', p: { x: 50, y: 50 } }];
    p.sources[1].points = [{ imageId: 'plan', role: 'patient', p: { x: 50, y: 10 } }];
    const b = newBarrier('chestWall', 1, p.sources);
    b.geometry = { imageId: 'plan', p1: { x: 0, y: 5 }, p2: { x: 100, y: 5 } };
    p.barriers = [b];
    let r = byId(p);
    expect(r.sourcesPlaced.outcome).toBe('done');
    expect(r.tubePoints.outcome).toBe('warn'); // primary measured from patient point
    expect(r.offsets.outcome).toBe('done');
    b.contributions[1].distance.offsetM = 0;
    r = byId(p);
    expect(r.offsets.outcome).toBe('warn');
    expect(r.offsets.auto?.detail).toMatch(/Wall 1/);
    p.sources[0].points = [];
    expect(byId(p).sourcesPlaced.auto?.detail).toMatch(/Table on Plan/);
  });
});
