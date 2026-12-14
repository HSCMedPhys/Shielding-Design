import { InfoTip } from './InfoTip';
import { useRef, useState } from 'react';
import { blankBranding, BUILT_IN_BRAND_LABEL, defaultBranding, FONT_STACKS, loadSavedBranding, onColor, readLogo, saveBrandingDefault, type Branding } from '../branding';
import { builtInValueNotes, DBT_VIEW_LABELS, dataDifferences, defaultDataTables, MATERIALS, TABLE_REFS, type DataTables, type DistributionId, type Fit, type MaterialId } from '../ncrp147';
import type { NmBasis, NmNuclideId } from '../nm';
import { HIGH_ENERGY_PET, type PetNuclideId } from '../pet';
import type { Project, ProjectInfo } from '../types';
import { clearSavedNotes, defaultNotes, loadSavedNotes, saveNotesDefault, type ConstructionNote } from '../notes';
import { uid } from '../project';
import { LENGTH_UNITS, type LengthUnit } from '../units';
import { NumberInput } from './inputs';

interface Props {
  project: Project;
  update: (fn: (p: Project) => Project) => void;
}

const INFO_FIELDS: { k: keyof ProjectInfo; label: string; wide?: boolean }[] = [
  { k: 'title', label: 'Report title', wide: true },
  { k: 'facility', label: 'Facility' },
  { k: 'room', label: 'Room' },
  { k: 'address', label: 'Address', wide: true },
  { k: 'client', label: 'Client / prepared for' },
  { k: 'date', label: 'Date' },
  { k: 'reportNumber', label: 'Report / project number' },
  { k: 'preparedBy', label: 'Prepared by' },
  { k: 'credentials', label: 'Credentials (e.g. Qualified Expert, DABR)' },
  { k: 'equipment', label: 'X-ray equipment (make/model, kVp)', wide: true },
];

export default function ProjectPanel({ project, update }: Props) {
  const [showData, setShowData] = useState(false);
  const setInfo = (k: keyof ProjectInfo, v: string) => update((p) => ({ ...p, info: { ...p.info, [k]: v } }));
  return (
    <div className="panel">
      <div className="card">
        <div className="card-title">Display units</div>
        <select
          value={project.displayUnit}
          onChange={(e) => update((p) => ({ ...p, displayUnit: e.target.value as LengthUnit }))}
        >
          {LENGTH_UNITS.map((u) => (
            <option key={u.id} value={u.id}>
              {u.label}
            </option>
          ))}
        </select>
        <p className="small muted">
          Changes how distances appear on the drawings, in the panels and in the report. All calculations are done in
          meters and millimeters. You can type any unit in a length field.
        </p>
      </div>

      <BrandingCard project={project} update={update} />

      <div className="card">
        <div className="card-title">Project information</div>
        <div className="grid2">
          {INFO_FIELDS.map((f) => (
            <label key={f.k} className={f.wide ? 'span2' : ''}>
              {f.label}
              <input
                type={f.k === 'date' ? 'date' : 'text'}
                value={project.info[f.k]}
                onChange={(e) => setInfo(f.k, e.target.value)}
              />
            </label>
          ))}
        </div>
      </div>

      <div className="card">
        <div className="card-title">Additional assumptions &amp; notes for the report</div>
        <textarea
          rows={6}
          value={project.assumptions}
          placeholder={'One per line, e.g.\nWalls are steel-stud with one layer of 5/8" gypsum each side.\nWorkload includes 20% growth allowance.'}
          onChange={(e) => update((p) => ({ ...p, assumptions: e.target.value }))}
        />
        <p className="small muted">The standard NCRP 147 assumptions are generated automatically in the report; add project-specific ones here.</p>
      </div>

      <NotesCard project={project} update={update} />

      <div className={`card ${project.data.verification.verified ? '' : 'warn'}`}>
        <div className="card-title">NCRP 147 data tables</div>
        <p className="small">
          {project.data.verification.verified ? (
            <>
              ✔ Verified by {project.data.verification.by || '—'} on {project.data.verification.date || '—'}.
            </>
          ) : (
            <>
              <b>Not yet signed off.</b> The built-in values have been checked against NCRP Report No. 147 (Tables 4.1, 4.4–4.7,
              A.1, B.1, C.1, Figs. A.2/A.3, Sec. 5.6), and the app reproduces the report’s Section 5 worked examples. If this
              project uses them unchanged, review and mark the tables verified below. The report is stamped DRAFT until you do.
            </>
          )}
        </p>
        <BuiltInNotice data={project.data} onLoad={() => update((p) => ({ ...p, data: defaultDataTables() }))} />
        <button onClick={() => setShowData((s) => !s)}>{showData ? 'Hide' : 'Review / edit'} data tables</button>
        {showData && <DataEditor data={project.data} set={(fn) => update((p) => ({ ...p, data: fn(p.data) }))} />}
      </div>
    </div>
  );
}

function BuiltInNotice({ data, onLoad }: { data: DataTables; onLoad: () => void }) {
  const [show, setShow] = useState(false);
  const diffs = dataDifferences(data, defaultDataTables());
  if (!diffs.length) return <p className="small muted">This project uses the built-in values.</p>;
  return (
    <div className="builtin-notice">
      <p className="small">
        <b>This project’s tables differ from the built-in values in {diffs.length} place(s).</b> This happens with
        projects started before the built-in values were updated, or when values were edited here.{' '}
        <button className="link" onClick={() => setShow((s) => !s)}>
          {show ? 'hide' : 'show'} differences
        </button>
      </p>
      {show && (
        <ul className="small">
          {diffs.map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
      )}
      <button
        onClick={() =>
          confirm('Replace this project’s data tables with the built-in values? Any edits you made here, and the verification sign-off, will be cleared.') &&
          onLoad()
        }
      >
        Load built-in values
      </button>
    </div>
  );
}

function DataEditor({ data, set }: { data: DataTables; set: (fn: (d: DataTables) => DataTables) => void }) {
  const setDist = (id: DistributionId, fn: (d: DataTables['distributions'][DistributionId]) => DataTables['distributions'][DistributionId]) =>
    set((d) => ({ ...d, distributions: { ...d.distributions, [id]: fn(d.distributions[id]) } }));

  const setFit = (id: DistributionId, which: 'primaryFit' | 'secondaryFit', m: MaterialId, k: keyof Fit, v: number | null) =>
    setDist(id, (dist) => {
      const cur = dist[which][m] ?? { alpha: NaN, beta: NaN, gamma: NaN };
      const next = { ...cur, [k]: v ?? NaN };
      const fits = { ...dist[which] } as Partial<Record<MaterialId, Fit>>;
      if ([next.alpha, next.beta, next.gamma].every((x) => isNaN(x))) delete fits[m];
      else fits[m] = next;
      return { ...dist, [which]: fits };
    });

  const v = data.verification;
  const num = (x: number | undefined) => (x === undefined || isNaN(x) ? null : x);

  return (
    <div className="data-editor">
      <h4>Design goals (P, air kerma) — {TABLE_REFS.designGoals}</h4>
      <div className="grid2">
        <label>
          <span className="lbl">Controlled (mGy/wk) <InfoTip id="designGoals" /></span>
          <NumberInput value={data.designGoals.controlled} onChange={(x) => x !== null && set((d) => ({ ...d, designGoals: { ...d.designGoals, controlled: x } }))} />
        </label>
        <label>
          <span className="lbl">Uncontrolled (mGy/wk) <InfoTip id="designGoals" /></span>
          <NumberInput value={data.designGoals.uncontrolled} onChange={(x) => x !== null && set((d) => ({ ...d, designGoals: { ...d.designGoals, uncontrolled: x } }))} />
        </label>
      </div>

      <h4>Workload distributions — K¹ per patient at 1 m (mGy)</h4>
      <table className="dtable">
        <thead>
          <tr>
            <th>Distribution</th>
            <th>Primary Kp¹ ({TABLE_REFS.kp1})</th>
            <th>Sec. side ({TABLE_REFS.ksec})</th>
            <th>Sec. fwd/back</th>
          </tr>
        </thead>
        <tbody>
          {Object.values(data.distributions).map((d) => (
            <tr key={d.id}>
              <td>{d.name}</td>
              <td>
                <NumberInput value={d.kp1} onChange={(x) => setDist(d.id, (o) => ({ ...o, kp1: x }))} placeholder="n/a" />
              </td>
              <td>
                <NumberInput value={d.ksecSide} onChange={(x) => setDist(d.id, (o) => ({ ...o, ksecSide: x }))} />
              </td>
              <td>
                <NumberInput value={d.ksecFwdBack} onChange={(x) => setDist(d.id, (o) => ({ ...o, ksecFwdBack: x }))} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {(['primaryFit', 'secondaryFit'] as const).map((which) => (
        <div key={which}>
          <h4>
            {which === 'primaryFit' ? 'Primary' : 'Secondary'} transmission fit parameters α, β (mm⁻¹), γ —{' '}
            {which === 'primaryFit' ? TABLE_REFS.primaryFit : TABLE_REFS.secondaryFit}
          </h4>
          <table className="dtable">
            <thead>
              <tr>
                <th>Distribution</th>
                <th>Material</th>
                <th>α</th>
                <th>β</th>
                <th>γ</th>
              </tr>
            </thead>
            <tbody>
              {Object.values(data.distributions).flatMap((d) =>
                MATERIALS.map((m) => {
                  const f = d[which][m.id];
                  return (
                    <tr key={d.id + m.id} className={f ? '' : 'empty'}>
                      <td>{d.name}</td>
                      <td>{m.name}</td>
                      {(['alpha', 'beta', 'gamma'] as const).map((k) => (
                        <td key={k}>
                          <NumberInput value={num(f?.[k])} onChange={(x) => setFit(d.id, which, m.id, k, x)} placeholder="enter" />
                        </td>
                      ))}
                    </tr>
                  );
                }),
              )}
            </tbody>
          </table>
        </div>
      ))}

      <h4>CT (DLP method) — {TABLE_REFS.ct}</h4>
      <div className="grid2">
        {(
          [
            ['kappaHead', 'κ head (cm⁻¹)'],
            ['kappaBody', 'κ body (cm⁻¹)'],
            ['bodyFactor', 'Body DLP factor'],
            ['contrastFactor', 'Contrast repeat factor'],
            ['dlpHead', 'Default head DLP (mGy·cm)'],
            ['dlpBody', 'Default body DLP (mGy·cm)'],
          ] as const
        ).map(([k, label]) => (
          <label key={k}>
            {label}
            <NumberInput value={data.ct[k]} onChange={(x) => x !== null && set((d) => ({ ...d, ct: { ...d.ct, [k]: x } }))} />
          </label>
        ))}
      </div>

      <h4>DBT scatter (tomosynthesis) — {TABLE_REFS.dbt}</h4>
      <div className="grid2">
        {(['cc2d', 't2d', 'a2d', 'cc3d', 't3d', 'a3d'] as const).map((k) => (
          <label key={k}>
            {DBT_VIEW_LABELS[k]} (mGy/view at 1 m)
            <NumberInput value={data.dbt.perView[k]} onChange={(x) => x !== null && set((d) => ({ ...d, dbt: { ...d.dbt, perView: { ...d.dbt.perView, [k]: x } } }))} />
          </label>
        ))}
        <label>
          Floor (mGy/patient at 1 m)
          <NumberInput value={data.dbt.floorPerPatient} onChange={(x) => x !== null && set((d) => ({ ...d, dbt: { ...d.dbt, floorPerPatient: x } }))} />
        </label>
        <label>
          Ceiling (mGy/patient at 1 m)
          <NumberInput value={data.dbt.ceilingPerPatient} onChange={(x) => x !== null && set((d) => ({ ...d, dbt: { ...d.dbt, ceilingPerPatient: x } }))} />
        </label>
      </div>
      <p className="small muted">DBT transmission fits (Yang 2017 Table 8) are in the “Digital breast tomosynthesis” rows of the fit tables above.</p>

      <details>
        <summary className="small">
          <b>Fits by tube potential</b> (CT and scatter-map sources) — {TABLE_REFS.kvp}
        </summary>
        {(['ctSecondary', 'kvpPrimary', 'kvpSecondary'] as const).map((tk) => (
          <div key={tk}>
            <div className="small" style={{ margin: '6px 0 2px' }}>
              <b>{tk === 'ctSecondary' ? 'CT scanner secondary' : tk === 'kvpPrimary' ? 'Primary beam' : 'Secondary'}</b>, α β (mm⁻¹) γ
              {tk === 'ctSecondary' && <span className="muted"> — {TABLE_REFS.ctSecondary}</span>}
            </div>
            <table className="dtable">
              <thead>
                <tr>
                  <th>kVp</th>
                  {MATERIALS.map((m) => (
                    <th key={m.id}>{m.short}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data[tk].map((row, ri) => (
                  <tr key={row.kvp}>
                    <td>{row.kvp}</td>
                    {MATERIALS.map((m) => {
                      const f = row.fits[m.id];
                      return (
                        <td key={m.id} className="kvp-cell">
                          {(['alpha', 'beta', 'gamma'] as const).map((k) => (
                            <NumberInput
                              key={k}
                              value={f ? f[k] : null}
                              placeholder="—"
                              onChange={(x) =>
                                set((d) => {
                                  const rows = structuredClone(d[tk]);
                                  const cur = rows[ri].fits[m.id] ?? { alpha: NaN, beta: NaN, gamma: NaN };
                                  rows[ri].fits[m.id] = { ...cur, [k]: x ?? NaN };
                                  return { ...d, [tk]: rows };
                                })
                              }
                            />
                          ))}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </details>

      <details>
        <summary className="small">
          <b>Dental fits</b> (NCRP 145 Tables F.4a constant potential, F.4b single phase) — {TABLE_REFS.dental}
        </summary>
        {(['fitsCP', 'fits1ph'] as const).map((tk) => (
          <div key={tk}>
            <div className="small" style={{ margin: '6px 0 2px' }}>
              <b>{tk === 'fitsCP' ? 'Constant potential / high frequency (Table F.4a)' : 'Single phase (Table F.4b; no concrete data)'}</b>, α β (mm⁻¹) γ
            </div>
            <FitRowsTable
              rows={data.dental[tk]}
              onChange={(rows) => set((d) => ({ ...d, dental: { ...d.dental, [tk]: rows } }))}
            />
          </div>
        ))}
      </details>

      <details>
        <summary className="small">
          <b>PET (AAPM TG-108)</b> — {TABLE_REFS.pet}
        </summary>
        <div className="grid2">
          <label>
            <span className="lbl">F-18 patient dose-rate constant (µSv·m²/MBq·h) <InfoTip id="petPatientConstant" /></span>
            <NumberInput value={data.pet.patientConstantF18} onChange={(x) => x !== null && set((d) => ({ ...d, pet: { ...d.pet, patientConstantF18: x } }))} />
          </label>
          <label>
            <span className="lbl">Body absorption (other nuclides) <InfoTip id="petBodyAbsorption" /></span>
            <NumberInput value={data.pet.bodyAbsorption} min={0} max={1} onChange={(x) => x !== null && set((d) => ({ ...d, pet: { ...d.pet, bodyAbsorption: x } }))} />
          </label>
          <label>
            <span className="lbl">Activity left after voiding <InfoTip id="petVoidFraction" /></span>
            <NumberInput value={data.pet.voidFraction} min={0} max={1} onChange={(x) => x !== null && set((d) => ({ ...d, pet: { ...d.pet, voidFraction: x } }))} />
          </label>
        </div>
        <div className="small" style={{ margin: '6px 0 2px' }}>
          <b>511 keV broad-beam fits</b> (Table V; iron used for steel), α β (mm⁻¹) γ
        </div>
        <table className="dtable">
          <tbody>
            {(['lead', 'concrete', 'steel'] as const).map((m) => {
              const f = data.pet.fits[m];
              return (
                <tr key={m}>
                  <td>{MATERIALS.find((x) => x.id === m)!.name}</td>
                  <td className="kvp-cell">
                    {(['alpha', 'beta', 'gamma'] as const).map((k) => (
                      <NumberInput
                        key={k}
                        value={f ? f[k] : null}
                        placeholder="—"
                        onChange={(x) =>
                          set((d) => ({
                            ...d,
                            pet: { ...d.pet, fits: { ...d.pet.fits, [m]: { ...(d.pet.fits[m] ?? { alpha: NaN, beta: NaN, gamma: NaN }), [k]: x ?? NaN } } },
                          }))
                        }
                      />
                    ))}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="small" style={{ margin: '6px 0 2px' }}>
          <b>Radionuclides</b> (Tables I and II): half-life (min), Γ effective dose equivalent (µSv·m²/MBq·h). Nuclides with photons
          above 511 keV are solved only with their own broad-beam TVL₁ / TVL₂ (mm, CNSC Radionuclide Information Booklet) for lead,
          steel and concrete: a blank pair blocks that material.
        </div>
        <table className="dtable">
          <tbody>
            {(Object.keys(data.pet.nuclides) as PetNuclideId[]).map((id) => {
              const n = data.pet.nuclides[id];
              const setN = (patch: Partial<typeof n>) => set((d) => ({ ...d, pet: { ...d.pet, nuclides: { ...d.pet.nuclides, [id]: { ...d.pet.nuclides[id], ...patch } } } }));
              const setL = (m: 'lead' | 'steel' | 'concrete', k: 'tvl1' | 'tvl2', x: number | null) =>
                setN({ layers: { ...n.layers, [m]: { ...(n.layers?.[m] ?? { hvl1: NaN, hvl2: NaN, tvl1: NaN, tvl2: NaN }), [k]: x ?? NaN } } });
              const v = (x: number | undefined) => (x !== undefined && Number.isFinite(x) ? x : null);
              return (
                <tr key={id}>
                  <td>{n.name}</td>
                  <td className="kvp-cell">
                    <NumberInput value={n.halfLifeMin} onChange={(x) => x !== null && setN({ halfLifeMin: x })} />
                    <NumberInput value={v(n.gamma)} onChange={(x) => setN({ gamma: x ?? NaN })} />
                  </td>
                  {HIGH_ENERGY_PET.has(id) ? (
                    (['lead', 'steel', 'concrete'] as const).map((m) => (
                      <td key={m} className="kvp-cell" title={`${m} TVL₁ / TVL₂ (mm)`}>
                        <span className="small muted">{m.slice(0, 2)}</span>
                        <NumberInput value={v(n.layers?.[m]?.tvl1)} onChange={(x) => setL(m, 'tvl1', x)} />
                        <NumberInput value={v(n.layers?.[m]?.tvl2)} onChange={(x) => setL(m, 'tvl2', x)} />
                      </td>
                    ))
                  ) : (
                    <td colSpan={3} className="small muted">TG-108 511 keV fits</td>
                  )}
                  <td className="small muted">{n.otherPhotons ? `also ${n.otherPhotons}` : ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </details>

      <details>
        <summary className="small">
          <b>Nuclear medicine</b> — {TABLE_REFS.nm}
        </summary>
        <label>
          <span className="lbl">Transmission data <InfoTip id="nmBasis" /></span>
          <select value={data.nm.basis} onChange={(e) => set((d) => ({ ...d, nm: { ...d.nm, basis: e.target.value as NmBasis } }))}>
            <option value="cnsc">CNSC RIB first/second TVLs, all nuclides (REGDOC-2.5.6 Eq. 1)</option>
            <option value="mc">Monte Carlo Archer fits where available (Oumano et al. 2025: Tc-99m, I-131, Lu-177)</option>
          </select>
        </label>
        <div className="small" style={{ margin: '6px 0 2px' }}>
          <b>Radionuclides</b>: half-life (h), Γ effective dose rate at 1 m (µSv·m²/MBq·h), lead / concrete TVL₁ TVL₂ (mm)
        </div>
        <table className="dtable">
          <tbody>
            {(Object.keys(data.nm.nuclides) as NmNuclideId[]).map((id) => {
              const n = data.nm.nuclides[id];
              const setN = (patch: Partial<typeof n>) => set((d) => ({ ...d, nm: { ...d.nm, nuclides: { ...d.nm.nuclides, [id]: { ...d.nm.nuclides[id], ...patch } } } }));
              const setL = (m: 'lead' | 'concrete', k: 'tvl1' | 'tvl2', x: number | null) =>
                x !== null && setN({ layers: { ...n.layers, [m]: { ...(n.layers[m] ?? { hvl1: NaN, hvl2: NaN, tvl1: NaN, tvl2: NaN }), [k]: x } } });
              return (
                <tr key={id}>
                  <td>{n.name}</td>
                  <td className="kvp-cell">
                    <NumberInput value={n.halfLifeH} onChange={(x) => x !== null && setN({ halfLifeH: x })} />
                    <NumberInput value={Number.isFinite(n.gamma) ? n.gamma : null} onChange={(x) => x !== null && setN({ gamma: x })} />
                  </td>
                  <td className="kvp-cell">
                    <NumberInput value={n.layers.lead?.tvl1 ?? null} onChange={(x) => setL('lead', 'tvl1', x)} />
                    <NumberInput value={n.layers.lead?.tvl2 ?? null} onChange={(x) => setL('lead', 'tvl2', x)} />
                  </td>
                  <td className="kvp-cell">
                    <NumberInput value={n.layers.concrete?.tvl1 ?? null} onChange={(x) => setL('concrete', 'tvl1', x)} />
                    <NumberInput value={n.layers.concrete?.tvl2 ?? null} onChange={(x) => setL('concrete', 'tvl2', x)} />
                  </td>
                  <td className="small muted">{n.mc ? 'MC fits' : n.leadTable ? 'lead: Smith & Stabin 2012 table' : ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="small muted">
          Steel layers and the Monte Carlo fits are used as published. Restore defaults to undo edits.
        </p>
      </details>

      <h4>Use factor presets — {TABLE_REFS.use}</h4>
      <table className="dtable">
        <tbody>
          {data.usePresets.map((u, i) => (
            <tr key={i}>
              <td>{u.label}</td>
              <td>{data.distributions[u.distribution].name}</td>
              <td>
                <NumberInput
                  value={u.U}
                  onChange={(x) =>
                    x !== null && set((d) => ({ ...d, usePresets: d.usePresets.map((y, j) => (j === i ? { ...y, U: x } : y)) }))
                  }
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h4>Preshielding x<sub>pre</sub> (mm) — {TABLE_REFS.preshield}</h4>
      <table className="dtable">
        <thead>
          <tr>
            <th>Configuration</th>
            {MATERIALS.map((m) => (
              <th key={m.id}>{m.short}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(['bucky', 'crossTable'] as const).map((k) => (
            <tr key={k}>
              <td>{k === 'bucky' ? 'Table / wall bucky' : 'Cross-table (no bucky)'}</td>
              {MATERIALS.map((m) => (
                <td key={m.id}>
                  <NumberInput
                    value={data.preshield[k][m.id] ?? null}
                    placeholder="—"
                    onChange={(x) =>
                      set((d) => {
                        const t = { ...d.preshield[k] };
                        if (x === null) delete t[m.id];
                        else t[m.id] = x;
                        return { ...d, preshield: { ...d.preshield, [k]: t } };
                      })
                    }
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="small muted">
        If a preshielding value is blank for the barrier material, the lead value is applied as a transmission factor.
      </p>
      {builtInValueNotes(data).length > 0 && (
        <div className="builtin-notice">
          <b className="small">Notes on values in use</b>
          <ul className="small">
            {builtInValueNotes(data).map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </div>
      )}

      <h4>Verification</h4>
      <div className="grid2">
        <label>
          Verified by
          <input value={v.by} onChange={(e) => set((d) => ({ ...d, verification: { ...d.verification, by: e.target.value } }))} />
        </label>
        <label>
          Date
          <input type="date" value={v.date} onChange={(e) => set((d) => ({ ...d, verification: { ...d.verification, date: e.target.value } }))} />
        </label>
        <label className="span2 check">
          <input
            type="checkbox"
            checked={v.verified}
            onChange={(e) => set((d) => ({ ...d, verification: { ...d.verification, verified: e.target.checked } }))}
          />
          I have checked these values against NCRP Report No. 147.
        </label>
      </div>
      <button
        className="danger"
        onClick={() => confirm('Reset all data tables in this project to the built-in defaults?') && set(() => defaultDataTables())}
      >
        Reset to defaults
      </button>
    </div>
  );
}

function BrandingCard({ project, update }: Props) {
  const b = project.branding;
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const set = (patch: Partial<Branding>) => update((p) => ({ ...p, branding: { ...p.branding, ...patch } }));
  const saved = loadSavedBranding();
  const isDefault = saved && JSON.stringify(saved) === JSON.stringify(b);
  const field = (k: keyof Branding, label: string, wide = false, placeholder = '') => (
    <label key={k} className={wide ? 'span2' : ''}>
      {label}
      <input value={(b[k] as string) ?? ''} placeholder={placeholder} onChange={(e) => set({ [k]: e.target.value } as Partial<Branding>)} />
    </label>
  );
  const color = (k: 'primary' | 'accent', label: string) => (
    <label>
      {label}
      <div className="inline color-pick">
        <input type="color" value={b[k]} onChange={(e) => set({ [k]: e.target.value })} />
        <input
          value={b[k]}
          onChange={(e) => {
            const v = e.target.value.trim();
            if (/^#[0-9a-f]{6}$/i.test(v)) set({ [k]: v });
          }}
          placeholder="#1f3a5f"
        />
      </div>
    </label>
  );
  return (
    <div className="card">
      <div className="card-title">Report branding</div>
      <div className="brand-preview" style={{ borderTopColor: b.primary, fontFamily: FONT_STACKS[b.font].css }}>
        {(() => {
          const band = (b.coverStyle ?? 'band') === 'band';
          const logo = band ? (b.logoOnDark ?? b.logo) : b.logo;
          return (
            <div
              className={`brand-preview-head ${band ? '' : 'light'}`}
              style={band ? { background: b.primary, color: onColor(b.primary) } : { borderBottom: `3px solid ${b.primary}`, color: b.primary }}
            >
              {logo ? <img src={logo} alt="logo" className={band && !b.logoOnDark ? 'boxed' : ''} /> : <span className="muted-logo">logo</span>}
              {(!logo || b.tagline) && (
                <div>
                  {!logo && <b>{b.companyName || 'Company name'}</b>}
                  <div className="small">{b.tagline}</div>
                </div>
              )}
            </div>
          );
        })()}
        <div className="brand-preview-body">
          <span style={{ color: b.primary, borderBottom: `2px solid ${b.accent}` }}>1. Shielding recommendations</span>
        </div>
      </div>
      <div className="grid2">
        <label className="span2">
          Logo
          <div className="inline">
            <button onClick={() => fileRef.current?.click()}>{b.logo ? 'Replace logo…' : 'Upload logo…'}</button>
            {b.logo && (
              <button className="link" onClick={() => set({ logo: null })}>
                remove
              </button>
            )}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/svg+xml,image/webp"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              try {
                set({ logo: await readLogo(f), logoOnDark: null });
              } catch (err) {
                setMsg((err as Error).message);
              }
            }}
          />
        </label>
        {field('companyName', 'Company name', false, defaultBranding().companyName)}
        {field('tagline', 'Tagline')}
        {color('primary', 'Primary color')}
        {color('accent', 'Accent color')}
        <label>
          Cover style
          <select value={b.coverStyle ?? 'band'} onChange={(e) => set({ coverStyle: e.target.value as Branding['coverStyle'] })}>
            <option value="light">Light (logo in color on white)</option>
            <option value="band">Band (logo on brand-colored band)</option>
          </select>
        </label>
        <label>
          Font style
          <select value={b.font} onChange={(e) => set({ font: e.target.value as Branding['font'] })}>
            {Object.entries(FONT_STACKS).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
        </label>
        {field('address', 'Address', true)}
        {field('phone', 'Phone')}
        {field('email', 'Email')}
        {field('website', 'Website', true, defaultBranding().website)}
        {field('footerNote', 'Footer note (e.g. confidentiality statement)', true)}
      </div>
      <div className="btn-row" style={{ marginTop: 8, flexWrap: 'wrap' }}>
        <button
          onClick={() => setMsg(saveBrandingDefault(b) ? 'Saved. New projects will start with this branding.' : 'Could not save in this browser.')}
          disabled={!!isDefault}
        >
          {isDefault ? '✔ This is my default' : 'Save as my default'}
        </button>
        {saved && !isDefault && <button onClick={() => set({ ...saved })}>Apply my saved default</button>}
        <button className="link" onClick={() => confirm(`Reset this project’s branding to the built-in ${BUILT_IN_BRAND_LABEL} branding?`) && set(defaultBranding())}>
          reset to {BUILT_IN_BRAND_LABEL}
        </button>
        <button className="link" onClick={() => confirm('Remove all company branding from this project’s report?') && set(blankBranding())}>
          no branding
        </button>
      </div>
      {msg && <p className="small muted">{msg}</p>}
    </div>
  );
}

/** Standard construction notes: include/exclude, edit, reorder, add; save as the firm default. */
function NotesCard({ project, update }: Props) {
  const notes = project.constructionNotes;
  const [msg, setMsg] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const set = (fn: (n: ConstructionNote[]) => ConstructionNote[]) => update((p) => ({ ...p, constructionNotes: fn(p.constructionNotes) }));
  const setNote = (id: string, patch: Partial<ConstructionNote>) => set((ns) => ns.map((n) => (n.id === id ? { ...n, ...patch } : n)));
  const move = (i: number, d: number) =>
    set((ns) => {
      const a = [...ns];
      const j = i + d;
      if (j < 0 || j >= a.length) return ns;
      [a[i], a[j]] = [a[j], a[i]];
      return a;
    });
  const included = notes.filter((n) => n.include).length;
  return (
    <div className="card">
      <div className="card-title">
        Construction notes (report)
        <span className="small muted"> — {included} of {notes.length} included</span>
        <div className="spacer" />
        <button className="link" onClick={() => setOpen((o) => !o)}>
          {open ? 'hide' : 'edit'}
        </button>
      </div>
      <p className="small muted">
        Printed under the recommendations: shielding height, joints, penetrations, doors, windows, slabs, inspection. Edit the wording for
        this project, or save it as your firm&apos;s default for new projects.
      </p>
      {open && (
        <>
          {notes.map((n, i) => (
            <div key={n.id} className={`note-edit ${n.include ? '' : 'off'}`}>
              <div className="note-head">
                <input type="checkbox" checked={n.include} onChange={(e) => setNote(n.id, { include: e.target.checked })} title="Include in report" />
                <input className="note-title" value={n.title} onChange={(e) => setNote(n.id, { title: e.target.value })} />
                <button className="icon" disabled={i === 0} onClick={() => move(i, -1)} title="Move up">
                  ↑
                </button>
                <button className="icon" disabled={i === notes.length - 1} onClick={() => move(i, 1)} title="Move down">
                  ↓
                </button>
                <button className="icon" onClick={() => set((ns) => ns.filter((x) => x.id !== n.id))} title="Remove">
                  ✕
                </button>
              </div>
              <textarea rows={3} value={n.text} onChange={(e) => setNote(n.id, { text: e.target.value })} />
            </div>
          ))}
          <div className="btn-row">
            <button className="link" onClick={() => set((ns) => [...ns, { id: uid(), title: 'New note', text: '', include: true }])}>
              ＋ add note
            </button>
            <div className="spacer" />
            <button
              onClick={() => setMsg(saveNotesDefault(notes) ? 'Saved. New projects will start with these notes.' : 'Could not save in this browser.')}
            >
              Save as my default
            </button>
            <button
              onClick={() => {
                const saved = loadSavedNotes();
                if (confirm(saved ? 'Replace these notes with your saved default notes?' : 'Replace these notes with the built-in notes?'))
                  set(() => structuredClone(saved ?? defaultNotes()));
              }}
            >
              Reset
            </button>
          </div>
          {loadSavedNotes() && (
            <button
              className="link small"
              onClick={() => {
                if (confirm('Forget your saved default notes? New projects will use the built-in notes.')) {
                  clearSavedNotes();
                  setMsg('Saved default cleared.');
                }
              }}
            >
              Clear my saved default
            </button>
          )}
          {msg && <p className="small">{msg}</p>}
        </>
      )}
    </div>
  );
}

/** Editable table of Archer fits by kVp. */
function FitRowsTable({ rows, onChange }: { rows: import('../kvpFits').KvpFit[]; onChange: (rows: import('../kvpFits').KvpFit[]) => void }) {
  return (
    <table className="dtable">
      <thead>
        <tr>
          <th>kVp</th>
          {MATERIALS.map((m) => (
            <th key={m.id}>{m.short}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, ri) => (
          <tr key={row.kvp}>
            <td>{row.kvp}</td>
            {MATERIALS.map((m) => {
              const f = row.fits[m.id];
              return (
                <td key={m.id} className="kvp-cell">
                  {(['alpha', 'beta', 'gamma'] as const).map((k) => (
                    <NumberInput
                      key={k}
                      value={f ? f[k] : null}
                      placeholder="—"
                      onChange={(x) => {
                        const next = structuredClone(rows);
                        const cur = next[ri].fits[m.id] ?? { alpha: NaN, beta: NaN, gamma: NaN };
                        next[ri].fits[m.id] = { ...cur, [k]: x ?? NaN };
                        onChange(next);
                      }}
                    />
                  ))}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
