import { measurementLengthM, pixelDistance } from '../calc';
import { autoDistance, mpp } from '../geometry';
import type { PlanImage, Point, Project } from '../types';
import { formatLength, type LengthUnit } from '../units';

export function DimensionLine({
  p1,
  p2,
  color,
  label,
  px,
  selected,
  dashed,
  ticks = true,
  hit,
}: {
  p1: Point;
  p2: Point;
  color: string;
  label: string;
  px: number;
  selected?: boolean;
  dashed?: boolean;
  ticks?: boolean;
  hit?: string;
}) {
  const len = pixelDistance(p1, p2) || 1;
  const nx = -(p2.y - p1.y) / len;
  const ny = (p2.x - p1.x) / len;
  const tick = 7 * px;
  const mx = (p1.x + p2.x) / 2;
  const my = (p1.y + p2.y) / 2;
  let ang = (Math.atan2(p2.y - p1.y, p2.x - p1.x) * 180) / Math.PI;
  if (ang > 90) ang -= 180;
  if (ang < -90) ang += 180;
  return (
    <g>
      <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke="#fff" strokeWidth={(selected ? 6 : 4.5) * px} strokeLinecap="round" />
      <line
        x1={p1.x}
        y1={p1.y}
        x2={p2.x}
        y2={p2.y}
        stroke={color}
        strokeWidth={(selected ? 3 : 2) * px}
        strokeDasharray={dashed ? `${8 * px} ${5 * px}` : undefined}
      />
      {ticks &&
        [p1, p2].map((p, i) => (
          <line key={i} x1={p.x - nx * tick} y1={p.y - ny * tick} x2={p.x + nx * tick} y2={p.y + ny * tick} stroke={color} strokeWidth={2 * px} />
        ))}
      {label && (
        <text
          transform={`translate(${mx} ${my}) rotate(${ang}) translate(0 ${-9 * px})`}
          textAnchor="middle"
          fontSize={13 * px}
          fontFamily="Inter, system-ui, sans-serif"
          fontWeight={600}
          fill={color}
          stroke="#fff"
          strokeWidth={4 * px}
          strokeLinejoin="round"
          paintOrder="stroke"
          style={{ userSelect: 'none' }}
          pointerEvents="none"
        >
          {label}
        </text>
      )}
      {hit && (
        <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke="transparent" strokeWidth={14 * px} data-hit={hit} style={{ cursor: 'pointer' }} />
      )}
    </g>
  );
}

function Handle({ p, px, color, hitKey }: { p: Point; px: number; color: string; hitKey?: string }) {
  return (
    <circle
      cx={p.x}
      cy={p.y}
      r={6 * px}
      fill="#fff"
      stroke={color}
      strokeWidth={2 * px}
      data-hit={hitKey ? `handle|${hitKey}` : undefined}
      style={{ cursor: 'move' }}
    />
  );
}

export interface OverlayProps {
  project: Project;
  image: PlanImage;
  unit: LengthUnit;
  /** size of one screen pixel in image units */
  px: number;
  selectedKey?: string | null;
  /** enable data-hit attributes and handles */
  interactive?: boolean;
  showAuto?: boolean;
}

/**
 * Everything drawn on top of a drawing: scale line, measured distances, barrier
 * lines, source markers and automatic source→barrier distances.
 * Hit targets carry data-hit="select|m:<id>", "select|b:<id>" or "handle|<key>".
 */
export default function Overlay({ project, image, unit, px, selectedKey, interactive, showAuto = true }: OverlayProps) {
  const ms = project.measurements.filter((m) => m.imageId === image.id);
  const barriers = project.barriers.filter((b) => b.geometry?.imageId === image.id);
  const k = mpp(image);

  // automatic distance lines (deduplicated: primary & secondary often share the same line)
  const autos = new Map<string, { from: Point; to: Point; color: string; label: string }>();
  if (showAuto) {
    for (const b of barriers) {
      for (const c of b.contributions) {
        if (c.distance.mode !== 'auto') continue;
        const a = autoDistance(c, b, project);
        if ('error' in a) continue;
        const s = project.sources.find((x) => x.id === c.sourceId)!;
        const key = `${b.id}|${a.from.x},${a.from.y}`;
        if (autos.has(key)) continue;
        autos.set(key, {
          from: a.from,
          to: a.to,
          color: s.color,
          label: a.lengthM === null ? 'no scale' : formatLength(a.lengthM, unit),
        });
      }
    }
  }

  return (
    <g>
      {image.scale && (
        <g>
          <DimensionLine
            p1={image.scale.p1}
            p2={image.scale.p2}
            color="#7c3aed"
            dashed
            px={px}
            label={`Scale: ${formatLength(image.scale.lengthM, unit)}`}
            hit={interactive ? 'select|scale' : undefined}
          />
          {interactive && selectedKey === 'scale' && (
            <>
              <Handle p={image.scale.p1} px={px} color="#7c3aed" hitKey="scale:p1" />
              <Handle p={image.scale.p2} px={px} color="#7c3aed" hitKey="scale:p2" />
            </>
          )}
        </g>
      )}

      {/* barrier lines */}
      {barriers.map((b) => {
        const g = b.geometry!;
        const sel = selectedKey === `b:${b.id}`;
        return (
          <g key={b.id}>
            <line x1={g.p1.x} y1={g.p1.y} x2={g.p2.x} y2={g.p2.y} stroke="#f59e0b" strokeOpacity={0.55} strokeWidth={(sel ? 12 : 9) * px} strokeLinecap="round" />
            <line x1={g.p1.x} y1={g.p1.y} x2={g.p2.x} y2={g.p2.y} stroke="#b45309" strokeWidth={1.5 * px} />
            <BarrierLabel p1={g.p1} p2={g.p2} px={px} text={b.name} />
            {interactive && (
              <line x1={g.p1.x} y1={g.p1.y} x2={g.p2.x} y2={g.p2.y} stroke="transparent" strokeWidth={14 * px} data-hit={`select|b:${b.id}`} style={{ cursor: 'pointer' }} />
            )}
            {interactive && sel && (
              <>
                <Handle p={g.p1} px={px} color="#b45309" hitKey={`b:${b.id}:p1`} />
                <Handle p={g.p2} px={px} color="#b45309" hitKey={`b:${b.id}:p2`} />
              </>
            )}
          </g>
        );
      })}

      {[...autos.entries()].map(([key, a]) => (
        <DimensionLine key={key} p1={a.from} p2={a.to} color={a.color} dashed ticks={false} px={px} label={a.label} />
      ))}

      {/* measured distances */}
      {ms.map((m) => {
        const L = k === null ? null : measurementLengthM(m, [image]);
        const sel = selectedKey === `m:${m.id}`;
        return (
          <g key={m.id}>
            <DimensionLine
              p1={m.p1}
              p2={m.p2}
              color={m.color}
              px={px}
              selected={sel}
              label={`${m.name}: ${L === null ? `${Math.round(pixelDistance(m.p1, m.p2))} px (no scale)` : formatLength(L, unit)}`}
              hit={interactive ? `select|m:${m.id}` : undefined}
            />
            {interactive && sel && (
              <>
                <Handle p={m.p1} px={px} color={m.color} hitKey={`m:${m.id}:p1`} />
                <Handle p={m.p2} px={px} color={m.color} hitKey={`m:${m.id}:p2`} />
              </>
            )}
          </g>
        );
      })}

      {image.scatter && <ScatterMapOverlay image={image} px={px} interactive={interactive} selectedKey={selectedKey} />}

      {/* source markers */}
      {project.sources.flatMap((s) =>
        s.points
          .filter((pt) => pt.imageId === image.id)
          .map((pt) => (
            <SourceMarker
              key={s.id + pt.role}
              p={pt.p}
              px={px}
              color={s.color}
              role={pt.role}
              label={pt.role === 'tube' ? `${s.name} tube` : pt.role === 'axis' ? `${s.name} table axis` : s.name}
              hitKey={interactive ? `s:${s.id}:${pt.role}` : undefined}
            />
          )),
      )}
    </g>
  );
}

function BarrierLabel({ p1, p2, px, text }: { p1: Point; p2: Point; px: number; text: string }) {
  let ang = (Math.atan2(p2.y - p1.y, p2.x - p1.x) * 180) / Math.PI;
  if (ang > 90) ang -= 180;
  if (ang < -90) ang += 180;
  // put label near the first third of the line so it doesn't collide with distance labels at the midpoint
  const x = p1.x + (p2.x - p1.x) * 0.2;
  const y = p1.y + (p2.y - p1.y) * 0.2;
  return (
    <text
      transform={`translate(${x} ${y}) rotate(${ang}) translate(0 ${16 * px})`}
      textAnchor="middle"
      fontSize={11 * px}
      fontWeight={700}
      fontFamily="Inter, system-ui, sans-serif"
      fill="#92400e"
      stroke="#fff"
      strokeWidth={3.5 * px}
      paintOrder="stroke"
      pointerEvents="none"
    >
      ▮ {text}
    </text>
  );
}

export function SourceMarker({
  p,
  px,
  color,
  role,
  label,
  hitKey,
}: {
  p: Point;
  px: number;
  color: string;
  role: 'patient' | 'tube' | 'axis';
  label: string;
  hitKey?: string;
}) {
  const r = 8 * px;
  if (role === 'axis')
    return (
      <g data-hit={hitKey ? `handle|${hitKey}` : undefined} style={{ cursor: hitKey ? 'move' : undefined }}>
        <rect x={p.x - r * 0.8} y={p.y - r * 0.8} width={r * 1.6} height={r * 1.6} transform={`rotate(45 ${p.x} ${p.y})`} fill={color} stroke="#fff" strokeWidth={2 * px} />
        <text x={p.x + r + 4 * px} y={p.y + 4 * px} fontSize={11 * px} fontWeight={700} fontFamily="Inter, system-ui, sans-serif" fill={color} stroke="#fff" strokeWidth={3.5 * px} paintOrder="stroke" pointerEvents="none">
          {label}
        </text>
      </g>
    );
  return (
    <g data-hit={hitKey ? `handle|${hitKey}` : undefined} style={{ cursor: hitKey ? 'move' : undefined }}>
      {role === 'patient' ? (
        <>
          <circle cx={p.x} cy={p.y} r={r} fill={color} stroke="#fff" strokeWidth={2 * px} />
          <circle cx={p.x} cy={p.y} r={2.2 * px} fill="#fff" />
        </>
      ) : (
        <polygon
          points={`${p.x},${p.y - r * 1.15} ${p.x + r},${p.y + r * 0.75} ${p.x - r},${p.y + r * 0.75}`}
          fill={color}
          stroke="#fff"
          strokeWidth={2 * px}
        />
      )}
      <text
        x={p.x + r + 4 * px}
        y={p.y + 4 * px}
        fontSize={12 * px}
        fontWeight={700}
        fontFamily="Inter, system-ui, sans-serif"
        fill={color}
        stroke="#fff"
        strokeWidth={3.5 * px}
        paintOrder="stroke"
        pointerEvents="none"
      >
        {label}
      </text>
    </g>
  );
}

/** Isocenter, table-axis arrow and digitized contour points of a manufacturer scatter map. */
function ScatterMapOverlay({ image, px, interactive, selectedKey }: { image: PlanImage; px: number; interactive?: boolean; selectedKey?: string | null }) {
  const s = image.scatter!;
  const col = '#be185d';
  const o = s.origin;
  const a = s.axisEnd;
  let arrow = null;
  if (o && a) {
    const ang = Math.atan2(a.y - o.y, a.x - o.x);
    const h = 10 * px;
    arrow = (
      <g>
        <line x1={o.x} y1={o.y} x2={a.x} y2={a.y} stroke="#fff" strokeWidth={5 * px} />
        <line x1={o.x} y1={o.y} x2={a.x} y2={a.y} stroke={col} strokeWidth={2.5 * px} />
        <polygon
          points={`${a.x},${a.y} ${a.x - h * Math.cos(ang - 0.4)},${a.y - h * Math.sin(ang - 0.4)} ${a.x - h * Math.cos(ang + 0.4)},${a.y - h * Math.sin(ang + 0.4)}`}
          fill={col}
        />
        <text x={a.x + 6 * px} y={a.y - 6 * px} fontSize={11 * px} fontWeight={700} fill={col} stroke="#fff" strokeWidth={3 * px} paintOrder="stroke" fontFamily="Inter, system-ui, sans-serif" pointerEvents="none">
          table axis
        </text>
      </g>
    );
  }
  return (
    <g>
      {arrow}
      {o && (
        <g data-hit={interactive ? 'handle|mo' : undefined} style={{ cursor: interactive ? 'move' : undefined }}>
          <circle cx={o.x} cy={o.y} r={9 * px} fill="#fff" stroke={col} strokeWidth={2.5 * px} />
          <path d={`M${o.x - 6 * px} ${o.y} H${o.x + 6 * px} M${o.x} ${o.y - 6 * px} V${o.y + 6 * px}`} stroke={col} strokeWidth={2 * px} />
          <text x={o.x + 12 * px} y={o.y + 16 * px} fontSize={11 * px} fontWeight={700} fill={col} stroke="#fff" strokeWidth={3 * px} paintOrder="stroke" fontFamily="Inter, system-ui, sans-serif" pointerEvents="none">
            isocenter
          </text>
        </g>
      )}
      {interactive && a && <circle cx={a.x} cy={a.y} r={6 * px} fill="transparent" data-hit="handle|ma" style={{ cursor: 'move' }} />}
      {s.points.map((pt) => {
        const sel = selectedKey === `mp:${pt.id}`;
        return (
          <g key={pt.id}>
            <circle cx={pt.p.x} cy={pt.p.y} r={(sel ? 6 : 4.5) * px} fill={col} stroke="#fff" strokeWidth={1.5 * px} />
            <text x={pt.p.x + 6 * px} y={pt.p.y - 5 * px} fontSize={10.5 * px} fontWeight={700} fill={col} stroke="#fff" strokeWidth={3 * px} paintOrder="stroke" fontFamily="Inter, system-ui, sans-serif" pointerEvents="none">
              {pt.value}
            </text>
            {interactive && (
              <circle cx={pt.p.x} cy={pt.p.y} r={8 * px} fill="transparent" data-hit={sel ? `handle|mp:${pt.id}` : `select|mp:${pt.id}`} style={{ cursor: sel ? 'move' : 'pointer' }} />
            )}
          </g>
        );
      })}
    </g>
  );
}
