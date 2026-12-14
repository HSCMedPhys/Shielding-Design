import { InfoTip } from './InfoTip';
import { useEffect, useState } from 'react';
import { computeBarrier, measurementLengthM, type BarrierResult } from '../calc';
import { storyHeight } from '../geometry';
import { CONCRETE_DENSITIES, MATERIALS, pcfToGcc, STD_CONCRETE_PCF, type DistributionId, type MaterialId } from '../ncrp147';
import { DENTAL_USE_FACTORS } from '../dental';
import { availableTemplates, doseUnit, usesPatientWorkload, newBarrier, newDentalPrimary, newPrimary, newSecondary, OFFSET_PRESETS, sourceForPreset, uid, type BarrierTemplate, type PrimaryPreset } from '../project';
import type { Barrier, BarrierLocation, Contribution, Project } from '../types';
import { formatLength, formatThicknessMm, isImperial, parseLength, type LengthUnit } from '../units';
import { DEFAULT_XRAY_BUSIEST_HOUR_PERCENT, HOURLY_LIMIT_CITE } from '../regs';
import { fmtT, LengthInput, NumberInput, sci } from './inputs';

interface Props {
  project: Project;
  update: (fn: (p: Project) => Project) => void;
  activeImageName: string | null;
  drawingBarrierId: string | null;
  onDrawBarrier: (barrierId: string) => void;
  /** open & scroll to a barrier (n changes on every request) */
  focus?: { id: string; n: number } | null;
}

const LOCATIONS: { id: BarrierLocation; label: string }[] = [
  { id: 'wall', label: 'Wall' },
  { id: 'door', label: 'Door' },
  { id: 'window', label: 'Window' },
  { id: 'floor', label: 'Floor (room below)' },
  { id: 'ceiling', label: 'Ceiling (room above)' },
  { id: 'other', label: 'Other' },
];

export function distanceGuidance(loc: BarrierLocation, storyHeightM?: number | null, unit: LengthUnit = 'm'): string {
  const story = (loc === 'floor' || loc === 'ceiling') && storyHeightM && storyHeightM > 0;
  if (story && loc === 'floor')
    return `Floor-to-floor height of the room below is entered, so draw the barrier line along THIS ROOM'S FLOOR. Distances are the source height above this floor (h); the floor below is h + H = h + ${formatLength(storyHeightM, unit)} away and the occupied point is 1.7 m (5' 7") above it: d = h + H − 1.7 m (NCRP 147 Sec. 4.2).`;
  if (story && loc === 'ceiling')
    return `Floor-to-floor height of this room is entered, so draw the barrier line along THIS ROOM'S FLOOR. Distances are the source height above this floor (h); the floor above is H − h = ${formatLength(storyHeightM, unit)} − h away and the occupied point is 0.5 m (1' 8") above it: d = H − h + 0.5 m (NCRP 147 Sec. 4.2).`;
  switch (loc) {
    case 'floor':
      return `On an elevation/section, draw the barrier line along the FLOOR OF THE ROOM BELOW. The occupied point is 1.7 m (5' 7") above that floor, so 1.7 m is subtracted (NCRP 147 Sec. 4.2).`;
    case 'ceiling':
      return `On an elevation/section, draw the barrier line along the FLOOR OF THE ROOM ABOVE. The occupied point is 0.5 m (1' 8") above that floor, so 0.5 m is added (NCRP 147 Sec. 4.2).`;
    case 'other':
      return 'Draw/measure to the nearest likely position of an occupant.';
    default:
      return 'On the floor plan, draw the barrier line along the wall face. 0.3 m (1 ft) is added for the nearest occupied point beyond it (NCRP 147 Sec. 4.2).';
  }
}

export default function BarriersPanel({ project, update, activeImageName, drawingBarrierId, onDrawBarrier, focus }: Props) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  useEffect(() => {
    if (!focus) return;
    setOpen((o) => ({ ...o, [focus.id]: true }));
    setTimeout(() => document.getElementById(`barrier-${focus.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  }, [focus?.n]);
  const unit = project.displayUnit;

  const setBarrier = (id: string, fn: (b: Barrier) => Barrier) =>
    update((p) => ({ ...p, barriers: p.barriers.map((b) => (b.id === id ? fn(b) : b)) }));

  const add = (t: BarrierTemplate) => {
    const b = newBarrier(t, project.barriers.filter((x) => x.location === 'wall').length + 1, project.sources);
    update((p) => ({ ...p, barriers: [...p.barriers, b] }));
    setOpen((o) => ({ ...o, [b.id]: true }));
  };

  return (
    <div className="panel">
      <div className="card">
        <div className="card-title">Room workload</div>
        {!usesPatientWorkload(project) && (
          <p className="small muted">
            All sources use the CT DLP method or manufacturer scatter maps, so their workloads (procedures or map units per
            week) are entered on the Sources tab. Record the basis below.
          </p>
        )}
        <div className="grid2">
          {usesPatientWorkload(project) && (
          <label>
            <span className="lbl">Patients per week (N) <InfoTip id="patientsPerWeek" /></span>
            <NumberInput
              value={project.patientsPerWeek}
              min={0}
              onChange={(v) => update((p) => ({ ...p, patientsPerWeek: v }))}
              placeholder="required"
            />
          </label>
          )}
          {project.sources.some((s) => s.method !== 'pet' && s.method !== 'nm') && (
            <label>
              <span className="lbl">X-ray busiest hour (% of weekly workload) <InfoTip text={`Share of the weekly x-ray workload delivered in the busiest hour, for the 20 µSv-in-any-hour check in uncontrolled areas (${HOURLY_LIMIT_CITE}). ${DEFAULT_XRAY_BUSIEST_HOUR_PERCENT}% is twice the average hour of a 40-hour week.`} /></span>
              <NumberInput
                value={project.xrayBusiestHourPercent}
                min={0}
                onChange={(v) => update((p) => ({ ...p, xrayBusiestHourPercent: v }))}
                placeholder={`e.g. ${DEFAULT_XRAY_BUSIEST_HOUR_PERCENT}`}
              />
            </label>
          )}
          <label className={usesPatientWorkload(project) ? '' : 'span2'}>
            <span className="lbl">Basis / source of workload <InfoTip id="workloadNote" /></span>
            <input
              value={project.workloadNote}
              placeholder="e.g. facility estimate incl. growth"
              onChange={(e) => update((p) => ({ ...p, workloadNote: e.target.value }))}
            />
          </label>
        </div>
        {project.sources.some((s) => s.method === 'pet' || s.method === 'nm') ? (
          <p className="small muted">
            N is the number of patients per week. Each PET or nuclear medicine source uses it unless it has its own
            patients/week (e.g. one of several uptake rooms or study types). Activity and times are set on each source.
          </p>
        ) : (
          <p className="small muted">
            N is the total number of patients per week for the room. Each workload distribution uses the per-patient air
            kerma values from NCRP 147.
          </p>
        )}
      </div>

      <div className="add-row">
        <select
          value=""
          onChange={(e) => {
            if (e.target.value) add(e.target.value as BarrierTemplate);
          }}
        >
          <option value="">＋ Add barrier…</option>
          {availableTemplates(project.sources).map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
      </div>

      {project.barriers.length === 0 && <p className="muted">No barriers yet. Add one for each wall, door, floor and ceiling.</p>}

      {project.barriers.map((b, idx) => {
        const r = computeBarrier(b, project);
        const isOpen = open[b.id] ?? false;
        return (
          <div key={b.id} id={`barrier-${b.id}`} className={`card barrier ${focus?.id === b.id ? 'focused' : ''}`}>
            <div className="barrier-head" onClick={() => setOpen((o) => ({ ...o, [b.id]: !isOpen }))}>
              <span className="chev">{isOpen ? '▾' : '▸'}</span>
              <div className="barrier-title">
                <b>{b.name || `Barrier ${idx + 1}`}</b>
                <div className="small muted">
                  {b.adjacentArea || 'adjacent area not set'} · T={fmtT(b.T)} · {b.controlled ? 'controlled' : 'uncontrolled'}
                </div>
              </div>
              <ResultBadge r={r} />
            </div>
            {isOpen && (
              <BarrierEditor
                b={b}
                r={r}
                project={project}
                unit={unit}
                set={(fn) => setBarrier(b.id, fn)}
                activeImageName={activeImageName}
                drawing={drawingBarrierId === b.id}
                onDraw={() => onDrawBarrier(b.id)}
                onDelete={() => {
                  if (confirm(`Delete barrier "${b.name}"?`))
                    update((p) => ({ ...p, barriers: p.barriers.filter((x) => x.id !== b.id) }));
                }}
                onDuplicate={() => {
                  const copy: Barrier = {
                    ...structuredClone(b),
                    id: uid(),
                    name: `${b.name} (copy)`,
                  };
                  copy.contributions.forEach((c) => (c.id = uid()));
                  copy.existing.forEach((l) => (l.id = uid()));
                  update((p) => {
                    const i = p.barriers.findIndex((x) => x.id === b.id);
                    const arr = [...p.barriers];
                    arr.splice(i + 1, 0, copy);
                    return { ...p, barriers: arr };
                  });
                  setOpen((o) => ({ ...o, [copy.id]: true }));
                }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

function ResultBadge({ r }: { r: BarrierResult }) {
  if (!r.ok) return <span className="badge err">incomplete</span>;
  if (!r.recommendation || r.requiredMm === 0) return <span className="badge ok">none req’d</span>;
  return <span className="badge rec">{r.recommendation.label.split(' (')[0]}</span>;
}

function BarrierEditor({
  b,
  r,
  project,
  unit,
  set,
  activeImageName,
  drawing,
  onDraw,
  onDelete,
  onDuplicate,
}: {
  b: Barrier;
  r: BarrierResult;
  project: Project;
  unit: LengthUnit;
  set: (fn: (b: Barrier) => Barrier) => void;
  activeImageName: string | null;
  drawing: boolean;
  onDraw: () => void;
  onDelete: () => void;
  onDuplicate: () => void;
}) {
  const data = project.data;
  const occPreset = data.occupancy.find((o) => Math.abs(o.T - b.T) < 1e-9);
  const [customT, setCustomT] = useState(!occPreset);

  const setC = (cid: string, fn: (c: Contribution) => Contribution) =>
    set((x) => ({ ...x, contributions: x.contributions.map((c) => (c.id === cid ? fn(c) : c)) }));

  return (
    <div className="barrier-body">
      <div className="grid2">
        <label>
          <span className="lbl">Barrier name <InfoTip id="barrierName" /></span>
          <input value={b.name} onChange={(e) => set((x) => ({ ...x, name: e.target.value }))} />
        </label>
        <label>
          <span className="lbl">Type <InfoTip id="barrierType" /></span>
          <select value={b.location} onChange={(e) => set((x) => ({ ...x, location: e.target.value as BarrierLocation }))}>
            {LOCATIONS.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
        <label className="span2">
          <span className="lbl">Adjacent area / occupied space beyond <InfoTip id="adjacentArea" /></span>
          <input
            value={b.adjacentArea}
            placeholder="e.g. Office 104, public corridor, parking lot"
            onChange={(e) => set((x) => ({ ...x, adjacentArea: e.target.value }))}
          />
        </label>
        <label className="span2">
          <span className="lbl">Shared occupied point (optional) <InfoTip id="sharedPoint" /></span>
          <input
            value={b.sharedPoint ?? ''}
            list="shared-points"
            placeholder="e.g. Corridor 110: same name on every barrier that faces it"
            onChange={(e) => set((x) => ({ ...x, sharedPoint: e.target.value || null }))}
          />
          <datalist id="shared-points">
            {[...new Set(project.barriers.map((x) => x.sharedPoint?.trim()).filter((v): v is string => !!v))].map((v) => (
              <option key={v} value={v} />
            ))}
          </datalist>
        </label>
        <label>
          <span className="lbl">Area classification <InfoTip id="areaClass" /></span>
          <select
            value={b.controlled ? 'c' : 'u'}
            onChange={(e) => set((x) => ({ ...x, controlled: e.target.value === 'c' }))}
          >
            <option value="u">Uncontrolled (P = {data.designGoals.uncontrolled} {doseUnit(project)}/wk)</option>
            <option value="c">Controlled (P = {data.designGoals.controlled} {doseUnit(project)}/wk)</option>
          </select>
        </label>
        <label>
          <span className="lbl">Occupancy factor T <InfoTip id="occupancy" /></span>
          <select
            value={customT ? 'custom' : String(occPreset?.T ?? 'custom')}
            onChange={(e) => {
              if (e.target.value === 'custom') return setCustomT(true);
              setCustomT(false);
              set((x) => ({ ...x, T: parseFloat(e.target.value) }));
            }}
            title={occPreset?.examples}
          >
            {data.occupancy.map((o) => (
              <option key={o.T} value={String(o.T)} title={o.examples}>
                {o.label} – {o.examples.split(/[,;]/)[0]}…
              </option>
            ))}
            <option value="custom">Custom…</option>
          </select>
          {customT && (
            <NumberInput value={b.T} min={0} max={1} step={0.01} onChange={(v) => v !== null && set((x) => ({ ...x, T: v }))} />
          )}
        </label>
        <label className="span2">
          <span className="lbl">Solve for added shielding material <InfoTip id="material" /></span>
          <select value={b.material} onChange={(e) => set((x) => ({ ...x, material: e.target.value as MaterialId }))}>
            {MATERIALS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          {b.material === 'concrete' && (
            <ConcreteDensity pcf={b.concreteDensityPcf} onChange={(pcf) => set((x) => ({ ...x, concreteDensityPcf: pcf }))} />
          )}
        </label>
      </div>
      {occPreset && <p className="small muted">T = {occPreset.label}: {occPreset.examples}</p>}

      <div className={`geom-box ${b.geometry ? 'ok' : ''}`}>
        <div>
          <b>Barrier line:</b>{' '}
          {b.geometry
            ? `drawn on “${project.images.find((i) => i.id === b.geometry!.imageId)?.name ?? '?'}”`
            : 'not drawn — needed for automatic distances'}
          <div className="small muted">{distanceGuidance(b.location, b.storyHeightM, unit)}</div>
          {(b.location === 'floor' || b.location === 'ceiling') && (
            <label className="story-height">
              <span className="lbl">
                {b.location === 'floor'
                  ? 'Room below: floor-to-floor height (its floor up to this room’s floor, incl. slab)'
                  : 'This room: floor-to-floor height (this floor up to the floor of the room above, incl. slab)'}{' '}
                <InfoTip id="storyHeight" />
              </span>
              <LengthInput
                valueM={b.storyHeightM ?? null}
                unit={unit}
                placeholder="optional – e.g. 14' 0&quot;"
                onChange={(v) => set((x) => ({ ...x, storyHeightM: v }))}
              />
              <span className="small muted">
                Leave blank to draw the line on the floor of the room {b.location === 'floor' ? 'below' : 'above'} instead.
                {b.location === 'floor' && ' Entering only the ceiling height of the room below (no plenum/slab) is conservative.'}
              </span>
            </label>
          )}
        </div>
        <div className="btn-col">
          <button className={drawing ? 'tool active' : ''} disabled={!activeImageName} onClick={onDraw} title={activeImageName ? `Draw on “${activeImageName}”` : 'Add a drawing first'}>
            {drawing ? 'Drawing…' : b.geometry ? 'Redraw' : 'Draw line'}
          </button>
          {b.geometry && (
            <button className="link" onClick={() => set((x) => ({ ...x, geometry: null }))}>
              clear
            </button>
          )}
        </div>
      </div>

      <div className="section-title">
        Existing shielding (credited)
        <button
          className="link"
          onClick={() =>
            set((x) => ({
              ...x,
              existing: [...x.existing, { id: uid(), material: 'concrete', mm: 0, note: '' }],
            }))
          }
        >
          ＋ add layer
        </button>
      </div>
      {b.existing.length === 0 && <p className="small muted">None (e.g. add a concrete floor slab for a floor barrier).</p>}
      {b.existing.some((l) => l.material === 'concrete') && (
        <p className="small muted">
          Slab on metal deck: enter the minimum concrete thickness above the flutes, not the nominal slab (NCRP 147 §2.3.5.3). Set the
          density for light-weight concrete.
        </p>
      )}
      {b.existing.some((l) => l.material === 'gypsum') && (
        <p className="small muted">Gypsum wallboard: credit 14 mm per nominal 5/8" sheet, its minimum thickness (NCRP 147).</p>
      )}
      {b.existing.map((l) => (
        <div key={l.id} className="layer-row">
          <select
            value={l.material}
            onChange={(e) =>
              set((x) => ({
                ...x,
                existing: x.existing.map((y) => (y.id === l.id ? { ...y, material: e.target.value as MaterialId } : y)),
              }))
            }
          >
            {MATERIALS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          {l.material === 'concrete' && (
            <ConcreteDensity
              compact
              pcf={l.densityPcf}
              onChange={(pcf) => set((x) => ({ ...x, existing: x.existing.map((y) => (y.id === l.id ? { ...y, densityPcf: pcf } : y)) }))}
            />
          )}
          <ThicknessInput
            mm={l.mm}
            unit={unit}
            onChange={(mm) =>
              set((x) => ({ ...x, existing: x.existing.map((y) => (y.id === l.id ? { ...y, mm } : y)) }))
            }
          />
          <input
            placeholder="note"
            value={l.note}
            onChange={(e) =>
              set((x) => ({
                ...x,
                existing: x.existing.map((y) => (y.id === l.id ? { ...y, note: e.target.value } : y)),
              }))
            }
          />
          <button className="icon" onClick={() => set((x) => ({ ...x, existing: x.existing.filter((y) => y.id !== l.id) }))}>
            ✕
          </button>
        </div>
      ))}

      <div className="section-title">Radiation contributions (summed)</div>
      {b.contributions.map((c, i) => (
        <ContributionEditor
          key={c.id}
          c={c}
          res={r.contributions[i]}
          barrierHasPrimary={b.contributions.some((y) => y.kind === 'primary')}
          story={storyHeight(b) !== null ? { loc: b.location as 'floor' | 'ceiling', H: storyHeight(b)! } : null}
          project={project}
          unit={unit}
          set={(fn) => setC(c.id, fn)}
          onDelete={() => set((x) => ({ ...x, contributions: x.contributions.filter((y) => y.id !== c.id) }))}
        />
      ))}
      <div className="btn-row">
        <select
          value=""
          onChange={(e) => {
            const v = e.target.value;
            if (!v) return;
            const [kind, arg] = v.split('|');
            let c: Contribution;
            if (kind === 'sec') c = newSecondary(b.location, project.sources.find((x) => x.id === arg) ?? null);
            else if (kind === 'dpri') c = newDentalPrimary(b.location, project.sources.find((x) => x.id === arg)!, 0.4);
            else {
              const preset = arg as PrimaryPreset;
              c = newPrimary(b.location, preset, sourceForPreset(project.sources, preset));
            }
            set((x) => ({ ...x, contributions: [...x.contributions, c] }));
          }}
        >
          <option value="">＋ Add contribution…</option>
          {project.sources.map((src) => (
            <option key={src.id} value={`sec|${src.id}`}>
              Secondary from {src.name}
            </option>
          ))}
          {project.sources.length === 0 && <option value="sec|">Secondary (leakage + scatter)</option>}
          {project.sources
            .filter((src) => src.method === 'dental' && src.dental?.unit !== 'pano')
            .map((src) => (
              <option key={'d' + src.id} value={`dpri|${src.id}`}>
                Primary from {src.name} (intraoral; set U)
              </option>
            ))}
          {(
            [
              ['chest', 'Primary – wall/chest bucky'],
              ['floor', 'Primary – table into floor'],
              ['crossTable', 'Primary – cross-table lateral'],
              ['wall3', 'Primary – other wall'],
            ] as const
          )
            .filter(([k]) => !project.sources.length || (sourceForPreset(project.sources, k) && !project.sources.every((x) => x.method === 'dental')))
            .map(([k, label]) => {
              const src = sourceForPreset(project.sources, k);
              return (
                <option key={k} value={`pri|${k}`}>
                  {label}
                  {src ? ` (${src.name})` : ''}
                </option>
              );
            })}
        </select>
      </div>

      <ResultBlock r={r} unit={unit} du={doseUnit(project)} />

      <label>
        <span className="lbl">Notes <InfoTip id="barrierNotes" /></span>
        <textarea
          rows={2}
          value={b.notes}
          onChange={(e) => set((x) => ({ ...x, notes: e.target.value }))}
          placeholder="Shown in the report under this barrier"
        />
      </label>
      <div className="btn-row right">
        <button onClick={onDuplicate}>Duplicate</button>
        <button className="danger" onClick={onDelete}>
          Delete barrier
        </button>
      </div>
    </div>
  );
}

/** Concrete density picker: standard-weight, light-weight, or a custom lb/ft³ value. */
export function ConcreteDensity({ pcf, onChange, compact }: { pcf: number | null | undefined; onChange: (pcf: number | null) => void; compact?: boolean }) {
  const v = pcf ?? STD_CONCRETE_PCF;
  const preset = CONCRETE_DENSITIES.find((d) => d.pcf === v);
  const [custom, setCustom] = useState(!preset);
  return (
    <span className="density-pick">
      <select
        value={custom ? 'custom' : String(v)}
        title="Concrete density (NCRP 147 fits assume standard-weight concrete; other densities are scaled by areal density)"
        onChange={(e) => {
          if (e.target.value === 'custom') return setCustom(true);
          setCustom(false);
          const n = parseFloat(e.target.value);
          onChange(n === STD_CONCRETE_PCF ? null : n);
        }}
      >
        {CONCRETE_DENSITIES.map((d) => (
          <option key={d.pcf} value={d.pcf}>
            {compact ? (d.pcf === STD_CONCRETE_PCF ? 'Standard 147 pcf' : `Light-wt ${d.pcf} pcf`) : d.label}
          </option>
        ))}
        <option value="custom">Other density…</option>
      </select>
      {custom && (
        <>
          <NumberInput value={v} min={40} max={250} step={1} onChange={(n) => n !== null && n > 0 && onChange(n === STD_CONCRETE_PCF ? null : n)} />
          <span className="small muted">lb/ft³ ({pcfToGcc(v).toFixed(2)} g/cm³)</span>
        </>
      )}
    </span>
  );
}

export function ThicknessInput({ mm, unit, onChange }: { mm: number; unit: LengthUnit; onChange: (mm: number) => void }) {
  const imp = isImperial(unit);
  const fmt = (v: number) => (v ? (imp ? `${+(v / 25.4).toFixed(3)} in` : `${+v.toFixed(1)} mm`) : '');
  const [t, setT] = useState(fmt(mm));
  return (
    <input
      value={t}
      placeholder={imp ? 'e.g. 4 in' : 'e.g. 100 mm'}
      onChange={(e) => setT(e.target.value)}
      onBlur={() => {
        const v = parseLength(t, imp ? 'in' : 'mm');
        if (v === null) return setT(fmt(mm));
        onChange(v * 1000);
        setT(fmt(v * 1000));
      }}
    />
  );
}

function ContributionEditor({
  c,
  res,
  barrierHasPrimary,
  story,
  project,
  unit,
  set,
  onDelete,
}: {
  c: Contribution;
  res: BarrierResult['contributions'][number];
  barrierHasPrimary: boolean;
  /** floor/ceiling barrier with a floor-to-floor height entered */
  story: { loc: 'floor' | 'ceiling'; H: number } | null;
  project: Project;
  unit: LengthUnit;
  set: (fn: (c: Contribution) => Contribution) => void;
  onDelete: () => void;
}) {
  const data = project.data;
  const source = project.sources.find((s) => s.id === c.sourceId) ?? null;
  const dental = source?.method === 'dental' ? source : null;
  const pet = source?.method === 'pet' || source?.method === 'nm';
  const nmSrc = source?.method === 'nm';
  const special = !!source && (source.method === 'ctDlp' || source.method === 'map' || source.method === 'cbct' || source.method === 'dexa' || pet || !!dental);
  const effDist = source ? source.distribution : c.distribution;
  const dists = Object.values(data.distributions).filter((d) => (c.kind === 'primary' ? d.kp1 !== null : true));
  const isPreset = OFFSET_PRESETS.some((o) => Math.abs(o.value - c.distance.offsetM) < 1e-9);
  const [customOffset, setCustomOffset] = useState(!isPreset);
  const distValue =
    c.distance.mode === 'auto' ? '__auto' : c.distance.mode === 'manual' ? '__manual' : (c.distance.measurementId ?? '');

  return (
    <div className={`contrib ${c.kind}`} style={source ? { borderLeftColor: source.color } : undefined}>
      <div className="contrib-head">
        <span className={`kind-tag ${c.kind}`}>{nmSrc ? 'NM γ' : pet ? 'PET 511 keV' : c.kind === 'primary' ? 'PRIMARY' : 'SECONDARY'}</span>
        <input className="name" value={c.label} onChange={(e) => set((x) => ({ ...x, label: e.target.value }))} />
        <button className="icon" title="Remove" onClick={onDelete}>
          ✕
        </button>
      </div>
      <div className="grid2">
        <label>
          <span className="lbl">Type <InfoTip id="contribType" /></span>
          <select
            disabled={pet}
            title={pet ? 'Radiopharmaceutical sources radiate in all directions; there is no primary beam' : undefined}
            value={c.kind}
            onChange={(e) => {
              const kind = e.target.value as Contribution['kind'];
              set((x) => ({
                ...x,
                kind,
                distribution: kind === 'primary' && data.distributions[x.distribution].kp1 === null ? 'rad_floor_other' : x.distribution,
              }));
            }}
          >
            <option value="primary">Primary beam</option>
            <option value="secondary">Secondary (leakage + scatter)</option>
          </select>
        </label>
        <label>
          <span className="lbl">Source (exam position) <InfoTip id="contribSource" /></span>
          <select
            value={c.sourceId ?? ''}
            onChange={(e) => {
              const sid = e.target.value || null;
              set((x) => ({
                ...x,
                sourceId: sid,
                distance: !sid && x.distance.mode === 'auto' ? { mode: 'measurement', measurementId: null, offsetM: x.distance.offsetM } : x.distance,
              }));
            }}
          >
            {project.sources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
            <option value="">None – choose distribution manually</option>
          </select>
        </label>
        {dental ? (
          <>
            <div className="span2 small special-note">
              Dental unit, NCRP 145 ({dental.dental?.unit === 'pano' ? 'panoramic: secondary only' : 'intraoral'}). kVp, workload and leakage
              are set on the source (Sources tab).
              {c.kind === 'secondary' && ' Scatter + leakage use (1 − U) of the workload, with U taken from this barrier’s primary contribution for the same unit (0 if none).'}
            </div>
            {c.kind === 'primary' && (
              <label className="span2">
                <span className="lbl">Use factor U (NCRP 145 Table F.2) <InfoTip id="useFactorDental" /></span>
                <div className="inline">
                  <NumberInput value={c.U} min={0} max={1} step={0.05} onChange={(v) => v !== null && set((x) => ({ ...x, U: v }))} />
                  <select value="" onChange={(e) => e.target.value && set((x) => ({ ...x, U: parseFloat(e.target.value) }))}>
                    <option value="">presets…</option>
                    {DENTAL_USE_FACTORS.map((u) => (
                      <option key={u.id} value={u.U}>
                        {u.label}: U = {u.U}
                      </option>
                    ))}
                  </select>
                </div>
              </label>
            )}
          </>
        ) : special ? (
          pet ? (
            <div className="span2 small special-note">
              {nmSrc ? 'Nuclear medicine source: photons from the patient in all directions.' : 'PET patient (AAPM TG-108): 511 keV from the patient in all directions.'}{' '}
              Activity, times and patients/week are set on the source (Sources tab); the distance is measured from the ● patient point.
            </div>
          ) : (
          <div className="span2 small special-note">
            {source!.method === 'ctDlp' ? 'CT – NCRP 147 DLP method' : source!.method === 'cbct' ? 'Cone-beam CT (vendor scatter per scan)' : source!.method === 'dexa' ? 'Bone densitometry (NCRP 147 Sec. 5.7)' : 'Manufacturer scatter map'}: secondary only. Workload and
            transmission data are set on the source (Sources tab).
          </div>
          )
        ) : (
        <label className="span2">
          <span className="lbl">Workload distribution <InfoTip id="workloadDistribution" /></span>
          <select
            value={effDist}
            disabled={!!source}
            title={source ? `Set by source “${source.name}” (change it on the Sources tab)` : undefined}
            onChange={(e) => set((x) => ({ ...x, distribution: e.target.value as DistributionId }))}
          >
            {(source ? Object.values(data.distributions) : dists).map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
                {source ? ' (from source)' : ''}
              </option>
            ))}
          </select>
        </label>
        )}
        {special ? null : c.kind === 'primary' ? (
          <>
            <label>
              <span className="lbl">Use factor U <InfoTip id="useFactor" /></span>
              <div className="inline">
                <NumberInput value={c.U} min={0} max={1} step={0.01} onChange={(v) => v !== null && set((x) => ({ ...x, U: v }))} />
                <select
                  value=""
                  onChange={(e) => {
                    const pr = data.usePresets[parseInt(e.target.value)];
                    if (pr) set((x) => ({ ...x, U: pr.U, distribution: pr.distribution }));
                  }}
                >
                  <option value="">presets…</option>
                  {data.usePresets.map((pr, i) => (
                    <option key={i} value={i}>
                      {pr.label}: U={pr.U}
                    </option>
                  ))}
                </select>
              </div>
            </label>
            <label>
              <span className="lbl">Preshielding (x<sub>pre</sub>) <InfoTip id="preshielding" /></span>
              <select
                value={c.preshield}
                onChange={(e) => set((x) => ({ ...x, preshield: e.target.value as Contribution['preshield'] }))}
              >
                <option value="none">None</option>
                <option value="bucky">Table/wall bucky ({data.preshield.bucky.lead} mm Pb)</option>
                <option value="crossTable">Cross-table cassette holder ({data.preshield.crossTable.lead} mm Pb)</option>
              </select>
            </label>
          </>
        ) : (
          <label className="span2">
            <span className="lbl">Secondary K value <InfoTip id="secondaryK" /></span>
            <select value={c.scatter} onChange={(e) => set((x) => ({ ...x, scatter: e.target.value as Contribution['scatter'] }))}>
              <option value="side">Leakage + side scatter (walls)</option>
              <option value="fwdBack">Leakage + forward/backscatter (floor, ceiling)</option>
            </select>
          </label>
        )}
        {c.kind === 'secondary' && barrierHasPrimary && (
          <label className="span2 check-inline">
            <input type="checkbox" checked={!!c.outsidePrimary} onChange={(e) => set((x) => ({ ...x, outsidePrimary: e.target.checked }))} />
            <span>
              Only reaches the wall outside the primary beam (e.g. scatter from the patient at the wall bucky, blocked by the image
              receptor inside the beam). The primary-beam area and the rest of the wall are then solved separately. <InfoTip id="outsidePrimary" />
            </span>
          </label>
        )}
        <label className="span2">
          <span className="lbl">Distance <InfoTip id="distance" /></span>
          <select
            value={distValue}
            onChange={(e) => {
              const v = e.target.value;
              set((x) => ({
                ...x,
                distance:
                  v === '__auto'
                    ? { mode: 'auto', offsetM: x.distance.offsetM }
                    : v === '__manual'
                      ? { mode: 'manual', valueM: null, offsetM: x.distance.offsetM }
                      : { mode: 'measurement', measurementId: v || null, offsetM: x.distance.offsetM },
              }));
            }}
          >
            {source && <option value="__auto">Automatic: {source.name} {c.kind === 'primary' ? 'tube' : 'patient'} → barrier line</option>}
            <option value="">— select a measured distance —</option>
            {project.images.map((img) => {
              const ms = project.measurements.filter((m) => m.imageId === img.id);
              if (!ms.length) return null;
              return (
                <optgroup key={img.id} label={img.name}>
                  {ms.map((m) => {
                    const L = measurementLengthM(m, project.images);
                    return (
                      <option key={m.id} value={m.id}>
                        {m.name} — {L === null ? 'no scale' : formatLength(L, unit)}
                      </option>
                    );
                  })}
                </optgroup>
              );
            })}
            <option value="__manual">{story ? 'Type the source height above the floor…' : 'Type a distance manually…'}</option>
          </select>
        </label>
        {c.distance.mode === 'manual' && (
          <label className="span2">
            {story ? `Source height above this room’s floor (${c.kind === 'primary' ? 'focal spot' : 'patient'})` : 'Manual distance'}
            <LengthInput
              valueM={c.distance.valueM}
              unit={unit}
              onChange={(v) => set((x) => ({ ...x, distance: { mode: 'manual', valueM: v, offsetM: x.distance.offsetM } }))}
            />
          </label>
        )}
        <label>
          <span className="lbl">Adjustment to drawn distance <InfoTip id="distanceAdjust" /></span>
          <select
            value={customOffset ? 'custom' : String(c.distance.offsetM)}
            onChange={(e) => {
              if (e.target.value === 'custom') return setCustomOffset(true);
              setCustomOffset(false);
              const off = parseFloat(e.target.value);
              set((x) => ({ ...x, distance: { ...x.distance, offsetM: off } }));
            }}
          >
            {OFFSET_PRESETS.map((o) => (
              <option key={o.value} value={String(o.value)}>
                {o.label}
              </option>
            ))}
            <option value="custom">Custom…</option>
          </select>
        </label>
        <label>
          {customOffset ? 'Custom (use − to subtract)' : 'Distance used'}
          {customOffset ? (
            <SignedLengthInput
              valueM={c.distance.offsetM}
              unit={unit}
              onChange={(v) => set((x) => ({ ...x, distance: { ...x.distance, offsetM: v } }))}
            />
          ) : (
            <div className="readout">{res?.distanceM ? formatLength(res.distanceM, unit) : '—'}</div>
          )}
        </label>
      </div>
      {res && res.ok && (
        <div className="small muted">
          {story && res.sourceHeightM != null && (
            <>
              h = {formatLength(res.sourceHeightM, unit)}{' '}
              {story.loc === 'floor' ? `+ H ${formatLength(story.H, unit)}` : `; H ${formatLength(story.H, unit)} − h`} ={' '}
            </>
          )}
          {res.baseDistanceM !== null && (
            <>
              {story ? '' : 'drawn '} {formatLength(res.baseDistanceM, unit)} {c.distance.offsetM >= 0 ? '+' : '−'}{' '}
              {formatLength(Math.abs(c.distance.offsetM), unit)} →{' '}
            </>
          )}
          d = <b>{formatLength(res.distanceM!, unit)}</b> ({res.distanceM!.toFixed(2)} m) ·{' '}
          {res.basis ? res.basis : <>K¹ = {sci(res.K1)} mGy/pt{c.kind === 'primary' ? ` · U = ${res.U}` : ''} · N = {res.N}</>} · unshielded ={' '}
          <b>
            {sci(res.unshieldedKerma)} {doseUnit(project)}/wk
          </b>
        </div>
      )}
      {res?.errors.map((e, i) => (
        <div key={i} className="error small">
          {e}
        </div>
      ))}
    </div>
  );
}

function SignedLengthInput({ valueM, unit, onChange }: { valueM: number; unit: LengthUnit; onChange: (m: number) => void }) {
  const fmt = (v: number) => (v === 0 ? '0' : (v < 0 ? '-' : '') + formatLength(Math.abs(v), unit));
  const [t, setT] = useState(fmt(valueM));
  const [bad, setBad] = useState(false);
  return (
    <input
      className={bad ? 'bad' : ''}
      value={t}
      onChange={(e) => {
        setT(e.target.value);
        setBad(false);
      }}
      onBlur={() => {
        const neg = t.trim().startsWith('-') || t.trim().startsWith('−');
        const v = parseLength(t.trim().replace(/^[-−]\s*/, ''), unit);
        if (v === null) return setBad(true);
        const m = neg ? -v : v;
        onChange(m);
        setT(fmt(m));
      }}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  );
}

function ResultBlock({ r, unit, du }: { r: BarrierResult; unit: LengthUnit; du: string }) {
  return (
    <div className={`result ${r.ok ? '' : 'incomplete'}`}>
      {r.errors.map((e, i) => (
        <div key={i} className="error">
          {e}
        </div>
      ))}
      {r.ok && (
        <>
          <div className="result-grid">
            <span>Design goal P / T</span>
            <span>
              {r.P} {du}/wk ÷ {fmtT(r.T)} = {sci(r.P / r.T)} {du}/wk
            </span>
            <span>Total unshielded {du === 'mSv' ? 'dose' : 'kerma'}</span>
            <span>{sci(r.totalUnshielded)} {du}/wk</span>
            <span>Required transmission B</span>
            <span>{r.requiredB! >= 1 ? '≥ 1 (no shielding needed)' : sci(r.requiredB)}</span>
            <span>Required added {r.barrier.material === 'lead' ? 'lead' : r.barrier.material}</span>
            <span>
              <b>{r.requiredMm! > 0 ? formatThicknessMm(r.requiredMm!, unit) : 'none'}</b>
            </span>
          </div>
          {r.shared && (
            <div className="small muted">
              Shared occupied point “{r.shared.label}”: P = {r.shared.P} {du}/wk is shared by{' '}
              {r.shared.members.map((m) => `${m.name} ${sci(m.P)}`).join(', ')} {du}/wk, split so the total weight of shielding is
              least. Combined T·dose at the point behind the required thicknesses: {sci(r.shared.shielded)} {du}/wk.
            </div>
          )}
          {r.densityScale !== 1 && r.requiredMm! > 0 && (
            <div className="small muted">
              Concrete at {Math.round(r.densityScale * STD_CONCRETE_PCF)} lb/ft³: {formatThicknessMm(r.requiredMm! * r.densityScale, unit)} of
              standard-weight concrete equivalent ÷ {r.densityScale.toFixed(3)}.
            </div>
          )}
          {r.zones && (
            <div className="small muted">
              Two zones (NCRP 147 §5.3.3): primary-beam area {formatThicknessMm(r.zones.primaryMm, unit)}; rest of the barrier{' '}
              {formatThicknessMm(r.zones.secondaryMm, unit)}. The {r.zones.governing === 'primary' ? 'primary-beam area' : 'secondary zone'} governs.
            </div>
          )}
          {r.hour && (
            <div className="small muted">
              Worst hour (no occupancy factor{r.hour.xray ? `; x-ray at ${r.hour.xrayPercent}% of the week` : ''}):{' '}
              {+(r.hour.unshielded * 1000).toPrecision(3)} µSv unshielded →{' '}
              {+(r.hour.shielded * 1000).toPrecision(3)} µSv at the required thickness
              {r.barrier.controlled ? '' : ` (limit ${r.hour.limit * 1000} µSv in any hour, uncontrolled, ${HOURLY_LIMIT_CITE})`}.
            </div>
          )}
          <div className="recommendation">Recommendation: {r.recommendation?.label}</div>
        </>
      )}
      {r.warnings.map((w, i) => (
        <div key={i} className="warn-text small">
          ⚠ {w}
        </div>
      ))}
    </div>
  );
}
