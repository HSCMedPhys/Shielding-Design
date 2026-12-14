import { forwardRef, useRef, useState } from 'react';
import type { BarrierResult } from '../calc';
import type { PlanImage } from '../types';

/** Distinct colors for recommendation groups, thinnest to thickest (colorblind-friendly order). */
const PALETTE = ['#2a9d8f', '#3a86ff', '#8338ec', '#fb8500', '#e63946', '#9d0208', '#6a4c93', '#1d3557', '#b5838d', '#386641'];
const NONE_COLOR = '#8a8f98';
const INCOMPLETE_COLOR = '#c9a227';

export interface PlanGroup {
  key: string;
  label: string;
  color: string;
  barriers: string[];
  dashed?: boolean;
}

/** Group barriers by their recommendation and give each group a color (same colors on every drawing). */
export function planGroups(results: BarrierResult[]): { groups: PlanGroup[]; colorOf: (r: BarrierResult) => PlanGroup } {
  const keyOf = (r: BarrierResult) =>
    !r.ok ? '~incomplete' : !r.requiredMm || r.requiredMm <= 0 ? '~none' : `${r.barrier.material}|${r.recommendation!.mm.toFixed(3)}|${r.recommendation!.label}`;
  const map = new Map<string, PlanGroup>();
  const order = (k: string) => (k.startsWith('lead|') ? 0 : k.startsWith('~') ? 2 : 1);
  const keys = [...new Set(results.map(keyOf))].sort((a, b) => {
    const o = order(a) - order(b);
    if (o) return o;
    const [ma, mma] = a.split('|');
    const [mb, mmb] = b.split('|');
    return ma === mb ? parseFloat(mma) - parseFloat(mmb) : ma.localeCompare(mb);
  });
  let i = 0;
  for (const k of keys) {
    if (k === '~none') map.set(k, { key: k, label: 'No additional shielding required', color: NONE_COLOR, barriers: [], dashed: true });
    else if (k === '~incomplete') map.set(k, { key: k, label: 'Calculation incomplete', color: INCOMPLETE_COLOR, barriers: [], dashed: true });
    else map.set(k, { key: k, label: k.split('|').slice(2).join('|'), color: PALETTE[i++ % PALETTE.length], barriers: [] });
  }
  for (const r of results) map.get(keyOf(r))!.barriers.push(r.barrier.name);
  return { groups: [...map.values()], colorOf: (r) => map.get(keyOf(r))! };
}

/** Short tag for the drawing, e.g. 1/16" Pb. */
function shortLabel(r: BarrierResult): string {
  if (!r.ok) return '?';
  if (!r.requiredMm || r.requiredMm <= 0) return 'none';
  const l = r.recommendation!.label;
  if (r.barrier.material === 'lead') return `${l.split(' ')[0]} Pb`;
  if (r.barrier.material === 'gypsum') {
    const n = l.match(/^(\d+) layer/);
    return n ? `${n[1]}× 5/8" GWB` : l;
  }
  return l.replace(/\s*\(.*\)$/, '');
}

/**
 * A drawing with every barrier on it colored by its recommendation, labelled, with a legend underneath:
 * the sheet an architect or contractor works from. Self-contained SVG so it can also be exported as PNG.
 */
export const ShieldingPlan = forwardRef<SVGSVGElement, { image: PlanImage; results: BarrierResult[]; heightNote: string }>(
  function ShieldingPlan({ image, results, heightNote }, ref) {
    const { groups, colorOf } = planGroups(results);
    const here = results.filter((r) => r.barrier.geometry?.imageId === image.id);
    const usedGroups = groups.filter((g) => here.some((r) => colorOf(r) === g));
    const W = image.width;
    const H = image.height;
    const u = Math.max(W, H) / 1000; // drawing unit
    const fs = Math.max(11, 15 * u);
    const legendRow = fs * 1.6;
    const legendH = fs * 1.2 + usedGroups.length * legendRow + fs * 2.4;
    const charW = fs * 0.56;
    return (
      <svg ref={ref} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${W} ${H + legendH}`} width="100%" fontFamily="Arial, Helvetica, sans-serif">
        <rect x={0} y={0} width={W} height={H + legendH} fill="#fff" />
        <image href={image.src} x={0} y={0} width={W} height={H} />
        {/* soften the drawing so the shielding stands out */}
        <rect x={0} y={0} width={W} height={H} fill="#fff" opacity={0.45} />
        {here.map((r) => {
          const g = r.barrier.geometry!;
          const c = colorOf(r);
          return (
            <line
              key={r.barrier.id}
              x1={g.p1.x}
              y1={g.p1.y}
              x2={g.p2.x}
              y2={g.p2.y}
              stroke={c.color}
              strokeWidth={9 * u}
              strokeLinecap="butt"
              strokeDasharray={c.dashed ? `${18 * u} ${10 * u}` : undefined}
              opacity={0.9}
            />
          );
        })}
        {here.map((r) => {
          const g = r.barrier.geometry!;
          const c = colorOf(r);
          const mx = (g.p1.x + g.p2.x) / 2;
          const my = (g.p1.y + g.p2.y) / 2;
          const dx = g.p2.x - g.p1.x;
          const dy = g.p2.y - g.p1.y;
          const len = Math.hypot(dx, dy) || 1;
          // label offset to one side of the line, kept inside the drawing
          let nx = -dy / len;
          let ny = dx / len;
          const off = 26 * u;
          if (mx + nx * off < 0 || mx + nx * off > W || my + ny * off < 0 || my + ny * off > H) {
            nx = -nx;
            ny = -ny;
          }
          const t1 = r.barrier.name;
          const t2 = shortLabel(r);
          const bw = Math.max(t1.length, t2.length) * charW + fs * 0.8;
          const bh = fs * 2.5;
          const cx = Math.min(Math.max(mx + nx * off, bw / 2), W - bw / 2);
          const cy = Math.min(Math.max(my + ny * off, bh / 2), H - bh / 2);
          return (
            <g key={r.barrier.id + 'l'}>
              <rect x={cx - bw / 2} y={cy - bh / 2} width={bw} height={bh} rx={fs * 0.3} fill="#fff" stroke={c.color} strokeWidth={2 * u} />
              <text x={cx} y={cy - fs * 0.15} textAnchor="middle" fontSize={fs * 0.85} fill="#333">
                {t1}
              </text>
              <text x={cx} y={cy + fs * 0.95} textAnchor="middle" fontSize={fs} fontWeight="bold" fill={c.color}>
                {t2}
              </text>
            </g>
          );
        })}
        {/* legend */}
        <g transform={`translate(0 ${H})`}>
          <line x1={0} y1={0} x2={W} y2={0} stroke="#999" strokeWidth={u} />
          <text x={fs} y={fs * 1.5} fontSize={fs} fontWeight="bold" fill="#222">
            Shielding legend
          </text>
          {usedGroups.map((g, i) => {
            const y = fs * 1.2 + (i + 1) * legendRow;
            return (
              <g key={g.key}>
                <line x1={fs} y1={y - fs * 0.35} x2={fs * 4} y2={y - fs * 0.35} stroke={g.color} strokeWidth={8 * u} strokeDasharray={g.dashed ? `${10 * u} ${6 * u}` : undefined} />
                <text x={fs * 5} y={y} fontSize={fs} fill="#222">
                  <tspan fontWeight="bold">{g.label}</tspan>
                  <tspan fill="#555"> — {g.barriers.filter((b) => here.some((r) => r.barrier.name === b)).join(', ')}</tspan>
                </text>
              </g>
            );
          })}
          <text x={fs} y={legendH - fs * 0.8} fontSize={fs * 0.85} fill="#555">
            {heightNote}
          </text>
        </g>
      </svg>
    );
  },
);

/** Render the plan SVG to a PNG and download it. */
export async function downloadPlanPng(svg: SVGSVGElement, filename: string) {
  const xml = new XMLSerializer().serializeToString(svg);
  const vb = svg.viewBox.baseVal;
  const scale = Math.min(2, 6000 / Math.max(vb.width, vb.height));
  const img = new Image();
  const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml' }));
  try {
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error('Could not render the drawing'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(vb.width * scale);
    canvas.height = Math.round(vb.height * scale);
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
    if (!blob) throw new Error('Could not create the PNG');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export const PLAN_NOTE = 'Wall shielding from the finished floor to 7′-0″ (2.1 m) unless noted. Doors, frames, windows and penetrations to match the adjacent wall.';

/** Report figure: the plan plus a download button (hidden in print). */
export function PlanFigure({ image, results, caption, fileBase }: { image: PlanImage; results: BarrierResult[]; caption: string; fileBase: string }) {
  const ref = useRef<SVGSVGElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <figure className="rpt-figure rpt-plan">
      <ShieldingPlan ref={ref} image={image} results={results} heightNote={PLAN_NOTE} />
      <figcaption>
        {caption}
        <button
          className="no-print plan-dl"
          disabled={busy}
          onClick={async () => {
            if (!ref.current) return;
            setBusy(true);
            try {
              await downloadPlanPng(ref.current, `${fileBase.replace(/[^\w\- ]+/g, '').trim() || 'shielding-plan'}.png`);
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? 'Saving…' : 'Download PNG'}
        </button>
      </figcaption>
    </figure>
  );
}
