import { describe, expect, it } from 'vitest';
import { computeBarrier } from '../calc';
import { planGroups } from '../components/ShieldingPlan';
import { newBarrier, newProject } from '../project';

describe('shielding plan legend groups', () => {
  it('groups barriers by recommendation, lead thinnest first, "none" last', () => {
    const p = newProject();
    p.patientsPerWeek = 125;
    const mk = (name: string, d: number) => {
      const b = newBarrier('secondaryWall', 1);
      b.name = name;
      b.contributions[0].distance = { mode: 'manual', valueM: d, offsetM: 0 };
      return b;
    };
    p.barriers = [mk('Near', 1.0), mk('Far', 20), mk('Mid', 2.0), mk('Mid 2', 2.0)];
    const results = p.barriers.map((b) => computeBarrier(b, p));
    const { groups, colorOf } = planGroups(results);
    expect(groups[groups.length - 1].label).toBe('No additional shielding required');
    expect(groups[groups.length - 1].barriers).toEqual(['Far']);
    expect(colorOf(results[2])).toBe(colorOf(results[3])); // same recommendation, same color
    const lead = groups.filter((g) => !g.dashed);
    expect(lead.length).toBeGreaterThanOrEqual(1);
    const mm = lead.map((g) => parseFloat(g.key.split('|')[1]));
    expect([...mm].sort((a, b) => a - b)).toEqual(mm);
  });
});
