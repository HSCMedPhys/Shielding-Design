import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import Report from '../components/Report';
import { InfoTip } from '../components/InfoTip';
import { defaultSources, newProject } from '../project';
import { TIPS } from '../tips';

const files = import.meta.glob<string>('../components/*.tsx', { query: '?raw', import: 'default', eager: true });
const ui = Object.entries(files).map(([f, src]) => ({ f: f.split('/').pop()!, src }));

describe('input info tooltips', () => {
  it('every tip has text and is used somewhere in the panels', () => {
    for (const [k, v] of Object.entries(TIPS)) {
      expect(v.length, k).toBeGreaterThan(20);
      expect(ui.some(({ src }) => src.includes(`<InfoTip id="${k}"`)), `${k} unused`).toBe(true);
    }
  });
  it('the report never uses them', () => {
    expect(ui.find((x) => x.f === 'Report.tsx')!.src).not.toContain('InfoTip');
    for (const rt of ['rad', 'ct', 'dental', 'pet', 'nm', 'dexa', 'cbct'] as const) {
      const p = newProject();
      p.sources = defaultSources(rt);
      expect(renderToStaticMarkup(<Report project={p} onClose={() => {}} />)).not.toContain('infotip');
    }
  });
  it('renders an accessible button, closed until hovered, focused or tapped', () => {
    const html = renderToStaticMarkup(<InfoTip id="occupancy" />);
    expect(html).toContain('type="button"');
    expect(html).toContain('aria-label="More information"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('role="tooltip"');
  });
});
