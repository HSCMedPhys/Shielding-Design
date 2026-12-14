import { measurementLengthM } from '../calc';
import { autoDistance } from '../geometry';
import type { Project } from '../types';
import { formatLength, isImperial } from '../units';

interface Props {
  project: Project;
  update: (fn: (p: Project) => Project) => void;
  activeImageId: string | null;
  selectedId: string | null;
  onSelect: (id: string, imageId: string) => void;
  onSetScale: () => void;
}

export default function DistancesPanel({ project, update, activeImageId, selectedId, onSelect, onSetScale }: Props) {
  const unit = project.displayUnit;
  const other = isImperial(unit) ? 'm' : 'ft-in';
  const activeImg = project.images.find((i) => i.id === activeImageId);

  const usedBy = (mid: string) =>
    project.barriers.filter((b) =>
      b.contributions.some((c) => c.distance.mode === 'measurement' && c.distance.measurementId === mid),
    );

  return (
    <div className="panel">
      {activeImg && (
        <div className={`scale-box ${activeImg.scale ? '' : 'warn'}`}>
          {activeImg.scale ? (
            <>
              <b>Scale set</b> on “{activeImg.name}”: {formatLength(activeImg.scale.lengthM, unit)} reference line.
            </>
          ) : (
            <>
              <b>No scale</b> on “{activeImg.name}”. Draw a line over a known dimension to calibrate.
            </>
          )}
          <button onClick={onSetScale}>{activeImg.scale ? 'Re-calibrate' : 'Set scale'}</button>
        </div>
      )}
      <p className="muted small">
        Use the <b>Measure</b> tool (M) to draw distances. Hold <kbd>Shift</kbd> to keep lines horizontal/vertical. Name
        each one here, then pick it in a barrier on the Barriers tab.
      </p>
      {project.images.length === 0 && <p className="muted">Add a floor plan or elevation image to begin.</p>}
      <AutoList project={project} />
      {project.images.map((img) => {
        const ms = project.measurements.filter((m) => m.imageId === img.id);
        if (ms.length === 0) return null;
        return (
          <div key={img.id} className="group">
            <div className="group-title">{img.name}</div>
            {ms.map((m) => {
              const L = measurementLengthM(m, project.images);
              const used = usedBy(m.id);
              return (
                <div
                  key={m.id}
                  className={`dist-row ${m.id === selectedId ? 'selected' : ''}`}
                  onClick={() => onSelect(m.id, img.id)}
                >
                  <input
                    type="color"
                    value={m.color}
                    onChange={(e) =>
                      update((p) => ({
                        ...p,
                        measurements: p.measurements.map((x) => (x.id === m.id ? { ...x, color: e.target.value } : x)),
                      }))
                    }
                    title="Line color"
                  />
                  <div className="dist-main">
                    <input
                      className="name"
                      value={m.name}
                      onChange={(e) =>
                        update((p) => ({
                          ...p,
                          measurements: p.measurements.map((x) => (x.id === m.id ? { ...x, name: e.target.value } : x)),
                        }))
                      }
                    />
                    <div className="small muted">
                      {used.length ? `Used in: ${used.map((b) => b.name).join(', ')}` : 'Not used in a barrier yet'}
                    </div>
                  </div>
                  <div className="dist-len">
                    {L === null ? (
                      <span className="warn-text">no scale</span>
                    ) : (
                      <>
                        <b>{formatLength(L, unit)}</b>
                        <div className="small muted">{formatLength(L, other)}</div>
                      </>
                    )}
                  </div>
                  <button
                    className="icon"
                    title="Delete distance"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (used.length && !confirm(`"${m.name}" is used in ${used.length} barrier(s). Delete anyway?`)) return;
                      update((p) => ({ ...p, measurements: p.measurements.filter((x) => x.id !== m.id) }));
                    }}
                  >
                    ✕
                  </button>
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

function AutoList({ project }: { project: Project }) {
  const unit = project.displayUnit;
  const rows = project.barriers.flatMap((b) =>
    b.contributions
      .filter((c) => c.distance.mode === 'auto')
      .map((c) => {
        const a = autoDistance(c, b, project);
        const s = project.sources.find((x) => x.id === c.sourceId);
        return { key: b.id + c.id, b, c, a, s };
      }),
  );
  if (!rows.length) return null;
  return (
    <div className="group">
      <div className="group-title">Automatic distances (source → barrier line)</div>
      {rows.map(({ key, b, c, a, s }) => (
        <div key={key} className="dist-row auto" style={{ borderLeft: `4px solid ${s?.color ?? '#94a3b8'}` }}>
          <div className="dist-main">
            <b>
              {s?.name ?? '?'} {c.kind === 'primary' ? '▲ tube' : '● patient'} → {b.name}
            </b>
            <div className="small muted">{c.label}</div>
          </div>
          <div className="dist-len">
            {'error' in a ? (
              <span className="warn-text small">{a.error}</span>
            ) : a.lengthM === null ? (
              <span className="warn-text">no scale</span>
            ) : (
              <>
                <b>{formatLength(a.lengthM, unit)}</b>
                <div className="small muted">
                  {c.distance.offsetM ? `${c.distance.offsetM > 0 ? '+' : '−'}${formatLength(Math.abs(c.distance.offsetM), unit)} → ${formatLength(a.lengthM + c.distance.offsetM, unit)}` : 'no adjustment'}
                </div>
              </>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
