import { InfoTip } from './InfoTip';
import { useState } from 'react';
import { defaultSources, newCbctSource, newCtSource, newDexaSource, newDentalSource, newNmSource, newPetSource, uid, newScatterMap, newSource, ROOM_TYPES, roomTypeInfo } from '../project';
import { defaultDentalParams, DENTAL_WORKLOADS, dentalAt1m, kermaPerWorkload, presetWorkload, type DentalParams } from '../dental';
import { mapProfile, profileAt } from '../scatterMap';
import { dbtPerPatient, sourceFitLabel, sourceTransmission } from '../calc';
import { DBT_MIX_PRESETS, DBT_VIEW_LABELS, type DbtMix } from '../ncrp147';
import type { PlanImage, Project, RoomType, ScatterMapData, Source, SourceRole } from '../types';
import type { DistributionId } from '../ncrp147';
import { NumberInput } from './inputs';
import { cbctWeeklyAt1m, HPA_UNKNOWN_SCANNER, HPA_WORKLOADS } from '../cbct';
import { defaultDexaParams, DEXA_SCATTER_PRESETS, dexaClearDistanceM, dexaWeeklyAt1m, type DexaParams } from '../dexa';
import { defaultPetParams, PET_PRESETS, petWeeklyAt1m, type PetNuclideId, type PetParams } from '../pet';
import { defaultNmParams, NM_PRESETS, nmFit, nmWeeklyAt1m, WENDT_SELF_SHIELDING, type NmNuclideId, type NmParams } from '../nm';

interface Props {
  project: Project;
  update: (fn: (p: Project) => Project) => void;
  activeImage: PlanImage | undefined;
  placing: { sourceId: string; role: SourceRole } | null;
  onPlace: (sourceId: string, role: SourceRole) => void;
  onMapTool: (imageId: string, tool: 'mapAxis' | 'mapPoint') => void;
}

export default function SourcesPanel({ project, update, activeImage, placing, onPlace, onMapTool }: Props) {
  const setSource = (id: string, fn: (s: Source) => Source) =>
    update((p) => ({ ...p, sources: p.sources.map((s) => (s.id === id ? fn(s) : s)) }));

  const usedIn = (sid: string) => project.barriers.filter((b) => b.contributions.some((c) => c.sourceId === sid));

  const setRoomType = (t: RoomType) => {
    const placed = project.sources.some((s) => s.points.length) || project.barriers.some((b) => b.contributions.some((c) => c.sourceId));
    const replace =
      !placed ||
      confirm(
        `Switch to ${roomTypeInfo(t).label} and replace the current sources with the typical ones for that room?\n\nPlaced markers will be lost, and barrier contributions that use the old sources will need updating. Press Cancel to change the room type but keep the current sources.`,
      );
    update((p) => ({
      ...p,
      roomType: t,
      sources: replace ? defaultSources(t) : p.sources,
      // keep the report title in step if it is still a default title
      info: ROOM_TYPES.some((r) => r.title === p.info.title) ? { ...p.info, title: roomTypeInfo(t).title } : p.info,
    }));
  };

  return (
    <div className="panel">
      <div className="card room-type">
        <div className="card-title">Room type <InfoTip id="roomType" /></div>
        <div className="room-type-opts">
          {ROOM_TYPES.map((r) => (
            <label key={r.id} className={`room-opt ${project.roomType === r.id ? 'active' : ''}`}>
              <input type="radio" name="roomType" checked={project.roomType === r.id} onChange={() => setRoomType(r.id)} />
              {r.label}
            </label>
          ))}
        </div>
        <p className="small muted">{roomTypeInfo(project.roomType).description}</p>
      </div>
      {project.roomType === 'dental' ? (
        <p className="small muted">
          Add one <b>dental unit</b> per operatory or machine (intraoral or panoramic). Place the <b>● patient</b> point at the patient’s
          head and the <b>▲ tube</b> point at the tube head if you want primary distances measured from it. Intraoral units aim primary
          radiation at the side walls (U 0.4) and the wall behind the patient (U 0.2); use the dental wall templates on the Barriers tab.
          Workload is in mA·min per week: images per week × mAs per image ÷ 60, or a Table F.3 estimate.
        </p>
      ) : project.roomType === 'mammo' ? (
        <p className="small muted">
          NCRP 147 (2004) predates breast tomosynthesis. The default <b>Mammo / DBT unit</b> uses the DBT scatter data of Yang
          et al.: per-view scatter at 1 m for walls and doors, with the exam mix you set below (J Radiol Prot 2017;37:230); per-patient
          values for the floor and ceiling (Med Phys 2016;43:1096); and the paper’s DBT transmission fits. Those data are for a
          Hologic Selenia Dimensions, so for other vendors use their scatter data where available. For a 2D-only unit, choose the
          “Mammography room (NCRP 147, 2D)” distribution. Place the <b>● patient</b> point at the breast support (about 1.2 m
          above the floor).
        </p>
      ) : project.roomType === 'pet' ? (
        <p className="small muted">
          In a PET facility the <b>injected patient is the source</b>. Add one source for each place a patient stays after injection:
          each <b>uptake room</b> or bay, the <b>PET scanner</b>, and any post-scan waiting area. Place the <b>● patient</b> point where
          the patient sits or lies (about 1 m above the floor on an elevation). Following <b>AAPM TG-108</b>, the weekly dose at 1 m is
          {project.data.pet.patientConstantF18} µSv·m²/MBq·h (F-18, after body absorption) × patients/week × activity × decay before arrival × time × R<sub>t</sub> (decay
          during the stay), × 0.85 if the patient has voided, and each barrier sums every location. Transmission uses the TG-108
          511 keV fits for lead, concrete and steel; nuclides with photons above 511 keV (Ga-68, Cu-64, Rb-82, I-124, Zr-89) use their own
          CNSC RIB tenth-value layers (Project › Data tables) instead. For a PET/CT, use <b>＋ Add CT component</b>: its CT scatter is summed at each
          barrier with its own fits.
        </p>
      ) : project.roomType === 'nm' ? (
        <p className="small muted">
          In nuclear medicine the <b>patient (or the syringe, vial or capsule) is the source</b>. Add one source for each place it
          stays: the <b>injection</b> or dose-administration room, <b>injected-patient waiting / uptake</b> areas, each <b>SPECT or
          gamma camera</b>, the <b>thyroid uptake</b> probe and any <b>therapy</b> room. Place the <b>● patient</b> point where the
          patient sits or lies. The weekly dose at 1 m is Γ (the nuclide’s effective dose rate at 1 m, CNSC Radionuclide Information
          Booklet) × patients/week × activity × decay before arrival × time × R<sub>t</sub> (decay during the stay, AAPM TG-108 Eq. 1),
          with optional credit for excretion and patient self-attenuation; each barrier sums every location. Transmission uses each
          nuclide’s lead, steel and concrete tenth-value layers (CNSC REGDOC-2.5.6), or Monte Carlo fits for Tc-99m, I-131 and Lu-177
          (Project › Data tables). F-18 and other PET locations can be added with the PET method; the CT of a SPECT/CT with ＋ Add CT
          component.
        </p>
      ) : project.roomType === 'cbct' ? (
        <p className="small muted">
          Place the <b>CBCT unit</b> isocenter (●, the patient’s head) on the floor plan and on an elevation. NCRP 145 and 147 predate
          dental cone-beam CT, so the source follows <b>AAPM TG-261</b> and <b>HPA-RPD-065</b>: for each protocol, enter the vendor’s
          maximum scatter at 1 m per scan and the scans per week; the weekly total is inverse-squared to each barrier. The primary
          beam is intercepted by the detector, so every barrier is secondary. Transmission defaults to the NCRP 147 120 kVp CT
          secondary fits (lead within about 0.1 mm of HPA-RPD-065 Table 1). If the vendor gives an isodose plot instead, switch the
          method to “Manufacturer scatter map”. A dental practice with intraoral or panoramic units as well can add those as
          “Dental unit – NCRP 145” sources.
        </p>
      ) : project.roomType === 'dexa' ? (
        <p className="small muted">
          Place the <b>DXA unit</b>’s ● scan centre (the middle of the table, at the patient) on the floor plan and on an elevation.
          Following <b>NCRP 147 Sec. 5.7</b>, the beam from under the table is intercepted by the detector, so every barrier is
          secondary: weekly scatter at 1 m = the manufacturer’s scattered air-kerma rate at 1 m × beam-on time per week (exams per
          week × scan time), inverse-squared to each barrier. NCRP 147 gives up to 0.04 mGy/h for fan beam and about 0.002 mGy/h for
          pencil beam; its example (fan beam, 60 patients a week, spine and hip at 15 s each) gives 0.02 mGy/wk at 1 m, so DXA rooms
          usually need <b>no structural shielding</b> (Sec. 2.2.9). Transmission uses the asymptotic HVL at the unit’s highest kVp, as
          NCRP 147 recommends for these heavily filtered beams.
        </p>
      ) : project.roomType === 'ct' ? (
        <p className="small muted">
          Place the <b>CT gantry</b> isocenter (●) on the floor plan and on an elevation. With the <b>NCRP 147 DLP method</b>,
          scatter is treated as isotropic and calculated from head and body procedures per week. With a <b>manufacturer scatter
          map</b>, also place the ◆ table-axis point (toward the couch) so the map’s direction-dependent values line up with the
          room. Transmission uses the NCRP 147 CT scanner secondary fits (Figs. A.2/A.3, 120 kVp by default; 140 kVp available).
        </p>
      ) : project.roomType === 'cardiac' || project.roomType === 'peripheral' || project.roomType === 'neuro' ? (
        <p className="small muted">
          The <b>C-arm</b> uses NCRP 147’s “{project.roomType === 'cardiac' ? 'Cardiac' : 'Peripheral'} angiography” workload
          {project.roomType === 'neuro' ? ' (which NCRP 147 states also applies to neuroangiography)' : ''} (
          {project.roomType === 'cardiac' ? '160' : '64'} mA·min per patient). Its primary beam is intercepted by the image receptor, so
          every barrier gets <b>secondary radiation only</b>. With this workload, expect more lead than in a rad or R&amp;F room.
          Place the <b>● patient</b> point at the C-arm isocenter on the plan and on an elevation. For a biplane lab, see the
          checklist note on modelling one source.
        </p>
      ) : project.roomType === 'rad' ? (
      <p className="small muted">
        Sources are the exam positions in the room. Each has its own NCRP 147 workload distribution. A typical rad room has a{' '}
        <b>Table</b> (table exams: primary into the floor and scatter everywhere) and a <b>Wall bucky</b> (upright exams:
        primary into the wall behind the bucky and scatter everywhere). Every barrier gets a contribution from each
        source, and they are <b>summed</b> to find the thickness. The table and wall-bucky distributions both use the room’s
        total patients per week; together they make up NCRP’s “Rad Room (all barriers)” workload.
      </p>
      ) : (
        <p className="small muted">
          The <b>Fluoro tube</b> uses NCRP 147’s “Fluoroscopy tube (R&amp;F room)” distribution (13 mA·min per patient). Its
          primary beam is intercepted by the image receptor, so it adds <b>secondary radiation only</b>, but a lot of it.
          {project.roomType === 'rf' && (
            <>
              {' '}
              The <b>Rad tube</b> uses “Rad tube (R&amp;F room)”: primary into the floor through the table bucky (U = 1,
              bucky preshielding), plus secondary. Both use the room’s patients per week and are summed at every barrier.
              If the room also has a wall bucky, add a source with the “Rad Room (chest bucky)” distribution.
            </>
          )}{' '}
          Place the fluoro tube’s <b>● patient</b> point at the patient on the table (the scatter origin).
        </p>
      )}
      {project.roomType !== 'pet' && project.roomType !== 'nm' && (
      <p className="small muted">
        Place each source on every drawing you measure from: on the floor plan, and on an elevation for the floor and
        ceiling. <b>● Patient</b> is where scatter comes from. <b>▲ Tube</b> is the focal spot, used for primary-beam
        distances (e.g. 72″ from the wall bucky). If no tube point is placed, the patient point is used.
      </p>
      )}

      <ScatterMapsCard project={project} update={update} activeImage={activeImage} onMapTool={onMapTool} />

      {project.sources.map((s) => {
        const used = usedIn(s.id);
        return (
          <div key={s.id} className="card source-card" style={{ borderLeft: `4px solid ${s.color}` }}>
            <div className="contrib-head">
              <input type="color" value={s.color} onChange={(e) => setSource(s.id, (x) => ({ ...x, color: e.target.value }))} />
              <input className="name" value={s.name} onChange={(e) => setSource(s.id, (x) => ({ ...x, name: e.target.value }))} />
              <button
                className="icon"
                title="Delete source"
                onClick={() => {
                  if (used.length && !confirm(`"${s.name}" is used in ${used.length} barrier(s). Delete it anyway? Those contributions will show an error until reassigned.`))
                    return;
                  update((p) => ({ ...p, sources: p.sources.filter((x) => x.id !== s.id) }));
                }}
              >
                ✕
              </button>
            </div>
            <label className="method-sel">
              <span className="lbl">Calculation method <InfoTip id="calcMethod" /></span>
              <select
                value={s.method ?? 'ncrp'}
                onChange={(e) => {
                  const m = e.target.value as NonNullable<Source['method']>;
                  setSource(s.id, (x) => ({
                    ...x,
                    method: m,
                    dental: m === 'dental' ? (x.dental ?? defaultDentalParams('intraoral')) : x.dental,
                    ct: x.ct ?? newCtSource(0).ct,
                    cbct: m === 'cbct' ? (x.cbct ?? newCbctSource(0).cbct) : x.cbct,
                    dexa: m === 'dexa' ? (x.dexa ?? defaultDexaParams()) : x.dexa,
                    pet: m === 'pet' ? (x.pet ?? defaultPetParams('uptake')) : x.pet,
                    nm: m === 'nm' ? (x.nm ?? defaultNmParams('camera')) : x.nm,
                    maps: x.maps ?? [],
                    transmission: x.transmission ?? (m === 'ctDlp' || m === 'cbct' || project.roomType === 'ct' || project.roomType === 'cbct' ? { basis: 'ctSecondary', kvp: 120 } : { basis: 'distribution', kvp: 120 }),
                  }));
                }}
              >
                <option value="ncrp">NCRP 147 workload distribution (K¹ per patient)</option>
                <option value="ctDlp">CT – NCRP 147 DLP method</option>
                <option value="map">Manufacturer scatter map(s)</option>
                <option value="dental">Dental unit – NCRP 145</option>
                <option value="cbct">Dental / maxillofacial CBCT – vendor scatter per scan</option>
                <option value="dexa">Bone densitometry (DXA) – NCRP 147 Sec. 5.7</option>
                <option value="pet">PET patient – AAPM TG-108 (511 keV)</option>
                <option value="nm">Nuclear medicine patient / source (Tc-99m, I-131, Lu-177…)</option>
              </select>
            </label>
            {s.method === 'dental' && <DentalFields s={s} set={(fn) => setSource(s.id, fn)} />}
            {s.method === 'pet' && <PetFields s={s} project={project} set={(fn) => setSource(s.id, fn)} />}
            {s.method === 'nm' && <NmFields s={s} project={project} set={(fn) => setSource(s.id, fn)} />}
            {s.method === 'dexa' && <DexaFields s={s} project={project} set={(fn) => setSource(s.id, fn)} />}
            {(s.method ?? 'ncrp') !== 'ncrp' && s.method !== 'dental' && s.method !== 'pet' && s.method !== 'nm' && s.method !== 'dexa' && <SpecialSourceFields s={s} project={project} set={(fn) => setSource(s.id, fn)} />}
            {(s.method ?? 'ncrp') === 'ncrp' && (
            <div className="grid2">
              <label>
                <span className="lbl">Workload distribution <InfoTip id="workloadDistribution" /></span>
                <select
                  value={s.distribution}
                  onChange={(e) => setSource(s.id, (x) => ({ ...x, distribution: e.target.value as DistributionId }))}
                >
                  {Object.values(project.data.distributions).map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="lbl">Patients/week (blank = room N) <InfoTip id="sourcePatients" /></span>
                <NumberInput
                  value={s.NOverride}
                  min={0}
                  placeholder={project.patientsPerWeek ? `room N = ${project.patientsPerWeek}` : 'room N'}
                  onChange={(v) => setSource(s.id, (x) => ({ ...x, NOverride: v }))}
                />
              </label>
            </div>
            )}
            {(s.method ?? 'ncrp') === 'ncrp' && s.distribution === 'dbt' && (
              <DbtMixEditor s={s} project={project} set={(fn) => setSource(s.id, fn)} />
            )}
            {activeImage ? (
              <div className="place-row">
                <span className="small muted">On “{activeImage.name}”:</span>
                {rolesFor(s).map((role) => {
                  const placed = s.points.some((pt) => pt.imageId === activeImage.id && pt.role === role);
                  const active = placing?.sourceId === s.id && placing.role === role;
                  return (
                    <span key={role} className="place-btns">
                      <button className={active ? 'tool active' : placed ? 'placed' : ''} onClick={() => onPlace(s.id, role)}>
                        {ROLE_ICON[role]} {placed ? 'Move' : 'Place'} {roleLabel(s, role)}
                      </button>
                      {placed && (
                        <button
                          className="icon"
                          title={`Remove ${role} point from this drawing`}
                          onClick={() =>
                            setSource(s.id, (x) => ({
                              ...x,
                              points: x.points.filter((pt) => !(pt.imageId === activeImage.id && pt.role === role)),
                            }))
                          }
                        >
                          ✕
                        </button>
                      )}
                    </span>
                  );
                })}
              </div>
            ) : (
              <p className="small muted">Add a drawing to place this source.</p>
            )}
            <div className="small muted">
              Placed on:{' '}
              {project.images
                .filter((i) => s.points.some((pt) => pt.imageId === i.id))
                .map((i) => {
                  const roles = s.points.filter((pt) => pt.imageId === i.id).map((pt) => ROLE_ICON[pt.role]);
                  return `${i.name} ${roles.join('')}`;
                })
                .join(', ') || 'no drawings yet'}
              {used.length ? ` · Used in ${used.length} barrier(s)` : ''}
            </div>
          </div>
        );
      })}

      <div className="btn-row">
        <button
          onClick={() =>
            update((p) => ({
              ...p,
              sources: [
                ...p.sources,
                p.roomType === 'ct'
                  ? { ...newCtSource(p.sources.length), name: `Source ${p.sources.length + 1}` }
                  : p.roomType === 'nm'
                  ? newNmSource('camera', p.sources.length, `SPECT / gamma camera ${p.sources.filter((x) => x.method === 'nm').length + 1}`)
                  : p.roomType === 'pet'
                  ? newPetSource('uptake', p.sources.length, `Uptake room ${p.sources.filter((x) => x.method === 'pet' && !x.pet?.delayH).length + 1}`)
                  : p.roomType === 'dexa'
                  ? newDexaSource(p.sources.length, 'fan', `DXA unit ${p.sources.filter((x) => x.method === 'dexa').length + 1}`)
                  : p.roomType === 'cbct'
                  ? newCbctSource(p.sources.length, `CBCT unit ${p.sources.filter((x) => x.method === 'cbct').length + 1}`)
                  : p.roomType === 'dental'
                  ? newDentalSource('intraoral', p.sources.length, `Intraoral unit ${p.sources.filter((x) => x.method === 'dental').length + 1}`)
                  : newSource(`Source ${p.sources.length + 1}`, 'rad_floor_other', p.sources.length),
              ],
            }))
          }
        >
          ＋ Add source
        </button>
        {project.roomType === 'pet' && (
          <>
            <button onClick={() => update((p) => ({ ...p, sources: [...p.sources, newPetSource('post', p.sources.length)] }))}>＋ Add post-scan waiting</button>
            <button
              onClick={() => update((p) => ({ ...p, sources: [...p.sources, { ...newCtSource(p.sources.length), name: 'PET/CT – CT component' }] }))}
            >
              ＋ Add CT component
            </button>
          </>
        )}
        {project.roomType === 'nm' && (
          <>
            {NM_PRESETS.filter((x) => x.id !== 'camera').map((pr) => (
              <button key={pr.id} title={pr.help} onClick={() => update((p) => ({ ...p, sources: [...p.sources, newNmSource(pr.id, p.sources.length)] }))}>
                ＋ {pr.label}
              </button>
            ))}
            <button onClick={() => update((p) => ({ ...p, sources: [...p.sources, newPetSource('uptake', p.sources.length, 'PET uptake (F-18)')] }))}>
              ＋ PET location
            </button>
            <button onClick={() => update((p) => ({ ...p, sources: [...p.sources, { ...newCtSource(p.sources.length), name: 'SPECT/CT – CT component' }] }))}>
              ＋ Add CT component
            </button>
          </>
        )}
        {project.roomType === 'dental' && (
          <button
            onClick={() => update((p) => ({ ...p, sources: [...p.sources, newCbctSource(p.sources.length)] }))}
          >
            ＋ Add CBCT unit
          </button>
        )}
        {project.roomType === 'dental' && (
          <button
            onClick={() =>
              update((p) => ({ ...p, sources: [...p.sources, newDentalSource('pano', p.sources.length, 'Panoramic unit')] }))
            }
          >
            ＋ Add panoramic unit
          </button>
        )}
      </div>
    </div>
  );
}

const ROLE_ICON: Record<SourceRole, string> = { patient: '●', tube: '▲', axis: '◆' };

function rolesFor(s: Source): SourceRole[] {
  if (s.method === 'map') return ['patient', 'axis'];
  if (s.method === 'ctDlp' || s.method === 'cbct' || s.method === 'dexa' || s.method === 'pet' || s.method === 'nm') return ['patient'];
  return ['patient', 'tube'];
}

function roleLabel(s: Source, role: SourceRole): string {
  if (role === 'axis') return 'table axis';
  if (role === 'patient' && s.method === 'dental') return 'patient (head)';
  if (role === 'tube' && s.method === 'dental') return 'tube head';
  if (role === 'patient' && (s.method === 'pet' || s.method === 'nm')) return 'patient';
  if (role === 'patient' && s.method === 'dexa') return 'scan centre';
  if (role === 'patient' && s.method && s.method !== 'ncrp') return 'isocenter';
  return role;
}

/** CT workload, scatter-map assignments and transmission basis for CT / map sources. */
function SpecialSourceFields({ s, project, set }: { s: Source; project: Project; set: (fn: (s: Source) => Source) => void }) {
  const d = project.data;
  const ct = s.ct ?? newCtSource(0).ct!;
  const setCt = (patch: Partial<NonNullable<Source['ct']>>) => set((x) => ({ ...x, ct: { ...(x.ct ?? ct), ...patch } }));
  const maps = project.images.filter((i) => i.kind === 'scatter');
  const tr = sourceTransmission(s);
  const kvps = (tr.basis === 'ctSecondary' ? d.ctSecondary : tr.basis === 'kvpSecondary' ? d.kvpSecondary : d.kvpPrimary).map((k) => k.kvp);
  return (
    <div className="special-fields">
      {s.method === 'ctDlp' && (
        <>
          <div className="grid2">
            <label>
              <span className="lbl">Head procedures / week <InfoTip id="ctProcedures" /></span>
              <NumberInput value={ct.headPerWeek} min={0} onChange={(v) => setCt({ headPerWeek: v })} placeholder="0" />
            </label>
            <label>
              <span className="lbl">Body procedures / week <InfoTip id="ctProcedures" /></span>
              <NumberInput value={ct.bodyPerWeek} min={0} onChange={(v) => setCt({ bodyPerWeek: v })} placeholder="0" />
            </label>
            <label>
              <span className="lbl">Head DLP (mGy·cm) <InfoTip id="ctDlp" /></span>
              <NumberInput value={ct.dlpHead} min={0} onChange={(v) => setCt({ dlpHead: v })} placeholder={`default ${d.ct.dlpHead}`} />
            </label>
            <label>
              <span className="lbl">Body DLP (mGy·cm) <InfoTip id="ctDlp" /></span>
              <NumberInput value={ct.dlpBody} min={0} onChange={(v) => setCt({ dlpBody: v })} placeholder={`default ${d.ct.dlpBody}`} />
            </label>
            <label className="span2 check">
              <input type="checkbox" checked={ct.contrast} onChange={(e) => setCt({ contrast: e.target.checked })} />
              <span className="lbl">Include contrast-enhanced repeats (×{d.ct.contrastFactor}) <InfoTip id="ctContrast" /></span>
            </label>
          </div>
          <p className="small muted">
            Scatter at 1 m = κ × DLP per procedure (κ head {d.ct.kappaHead}, body {d.ct.kappaBody} × {d.ct.bodyFactor} cm⁻¹). Use DLPs from
            the facility’s protocols where possible; blank fields use the data-table defaults.
          </p>
        </>
      )}
      {s.method === 'cbct' && <CbctFields s={s} set={set} />}
      {s.method === 'map' && (
        <div className="map-assign">
          <div className="small"><b>Scatter maps used</b> (plan map for walls, elevation map for floor/ceiling) <InfoTip id="scatterMaps" /></div>
          {(s.maps ?? []).map((m, i) => {
            const img = project.images.find((x) => x.id === m.imageId);
            return (
              <div key={i} className="map-row">
                <select value={m.imageId} onChange={(e) => set((x) => ({ ...x, maps: (x.maps ?? []).map((y, j) => (j === i ? { ...y, imageId: e.target.value } : y)) }))}>
                  <option value="">— choose map —</option>
                  {maps.map((im) => (
                    <option key={im.id} value={im.id}>
                      {im.name} ({im.scatter?.view})
                    </option>
                  ))}
                </select>
                <NumberInput
                  value={m.perWeek}
                  min={0}
                  placeholder={img?.scatter ? `units/wk (${img.scatter.perUnit})` : 'units/wk'}
                  onChange={(v) => set((x) => ({ ...x, maps: (x.maps ?? []).map((y, j) => (j === i ? { ...y, perWeek: v } : y)) }))}
                />
                <button className="icon" onClick={() => set((x) => ({ ...x, maps: (x.maps ?? []).filter((_, j) => j !== i) }))}>
                  ✕
                </button>
              </div>
            );
          })}
          <button className="link" onClick={() => set((x) => ({ ...x, maps: [...(x.maps ?? []), { imageId: maps[0]?.id ?? '', perWeek: null }] }))}>
            ＋ add map
          </button>
          {!maps.length && <p className="small warn-text">No scatter maps yet. Add the vendor plot as a drawing and set its type to “Scatter map”.</p>}
          <p className="small muted">
            Workload per week is in the map’s own units. For example, a map “per scan” gets scans/week, and a map “per 100 mAs”
            gets (total mAs/week) ÷ 100. Use separate head- and body-phantom maps with their own workloads where the vendor gives both.
          </p>
          <label className="check small">
            <input type="checkbox" checked={!!s.mapMirror} onChange={(e) => set((x) => ({ ...x, mapMirror: e.target.checked }))} />
            <span className="lbl">Room drawing is mirrored relative to the map (left/right swapped) <InfoTip id="mapMirror" /></span>
          </label>
        </div>
      )}
      <div className="grid2">
        <label>
          <span className="lbl">Barrier transmission data <InfoTip id="transmissionBasis" /></span>
          <select value={tr.basis} onChange={(e) => set((x) => ({ ...x, transmission: { ...tr, basis: e.target.value as typeof tr.basis } }))}>
            <option value="ctSecondary">CT scanner secondary fit (NCRP 147 Figs. A.2/A.3)</option>
            <option value="kvpPrimary">Primary-beam fit at kVp</option>
            <option value="kvpSecondary">Secondary fit at kVp</option>
            <option value="distribution">Workload distribution secondary fit</option>
          </select>
        </label>
        {tr.basis === 'distribution' ? (
          <label>
            <span className="lbl">Distribution <InfoTip id="workloadDistribution" /></span>
            <select value={s.distribution} onChange={(e) => set((x) => ({ ...x, distribution: e.target.value as DistributionId }))}>
              {Object.values(d.distributions).map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label>
            <span className="lbl">kVp <InfoTip id="transmissionKvp" /></span>
            <select value={kvps.includes(tr.kvp) ? tr.kvp : ''} onChange={(e) => set((x) => ({ ...x, transmission: { ...tr, kvp: parseInt(e.target.value) } }))}>
              {!kvps.includes(tr.kvp) && <option value="">choose…</option>}
              {kvps.map((k) => (
                <option key={k} value={k}>
                  {k} kVp
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <p className="small muted">Transmission: {sourceFitLabel(s, d)}. Secondary radiation only.</p>
    </div>
  );
}

/** PET patient location (AAPM TG-108): nuclide, activity, time from injection, time here, voiding. */
function PetFields({ s, project, set }: { s: Source; project: Project; set: (fn: (s: Source) => Source) => void }) {
  const q = s.pet ?? defaultPetParams();
  const data = project.data.pet;
  const setQ = (patch: Partial<PetParams>) => set((x) => ({ ...x, pet: { ...(x.pet ?? q), ...patch } }));
  const N = s.NOverride ?? project.patientsPerWeek;
  const w = petWeeklyAt1m(q, N, data);
  const toMin = (h: number | null) => (h === null ? null : +(h * 60).toFixed(4));
  return (
    <div className="special-fields">
      <div className="btn-row cbct-presets">
        <span className="small muted">Presets:</span>
        {PET_PRESETS.map((pr) => (
          <button key={pr.id} className="link" title={pr.help} onClick={() => setQ({ ...defaultPetParams(pr.id), simultaneous: q.simultaneous })}>
            {pr.label}
          </button>
        ))}
      </div>
      <div className="grid2">
        <label>
          <span className="lbl">Radionuclide <InfoTip id="petNuclide" /></span>
          <select value={q.nuclide} onChange={(e) => setQ({ nuclide: e.target.value as PetNuclideId })}>
            {(Object.keys(data.nuclides) as PetNuclideId[]).map((id) => (
              <option key={id} value={id}>
                {data.nuclides[id].name} (T½ {data.nuclides[id].halfLifeMin < 120 ? `${+data.nuclides[id].halfLifeMin.toFixed(2)} min` : `${+(data.nuclides[id].halfLifeMin / 60).toFixed(1)} h`})
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="lbl">Activity per patient (MBq) <InfoTip id="petActivity" /></span>
          <NumberInput value={q.activityMBq} min={0} placeholder="e.g. 555" onChange={(v) => setQ({ activityMBq: v })} />
        </label>
        <label>
          <span className="lbl">Time from injection to arrival (min) <InfoTip id="petDelay" /></span>
          <NumberInput value={toMin(q.delayH)} min={0} placeholder="0" onChange={(v) => setQ({ delayH: (v ?? 0) / 60 })} />
        </label>
        <label>
          <span className="lbl">Time here per patient (min) <InfoTip id="petDuration" /></span>
          <NumberInput value={toMin(q.durationH)} min={0} placeholder="e.g. 60" onChange={(v) => setQ({ durationH: v === null ? null : v / 60 })} />
        </label>
        <label>
          <span className="lbl">Patients/week here (blank = room N) <InfoTip id="petPatients" /></span>
          <NumberInput
            value={s.NOverride}
            min={0}
            placeholder={project.patientsPerWeek ? `room N = ${project.patientsPerWeek}` : 'room N'}
            onChange={(v) => set((x) => ({ ...x, NOverride: v }))}
          />
        </label>
        <label>
          <span className="lbl">Patients here at once (hourly check) <InfoTip id="simultaneous" /></span>
          <NumberInput value={q.simultaneous} min={1} step={1} onChange={(v) => setQ({ simultaneous: Math.max(1, v ?? 1) })} />
        </label>
        <label className="check">
          <input type="checkbox" checked={q.voided} onChange={(e) => setQ({ voided: e.target.checked })} />
          <span className="lbl">Patient has voided (activity × {data.voidFraction}) <InfoTip id="petVoided" /></span>
        </label>
        <label className="check">
          <input type="checkbox" checked={q.patient} onChange={(e) => setQ({ patient: e.target.checked })} />
          <span className="lbl">Source is a patient (body absorption) <InfoTip id="petPatientSource" /></span>
        </label>
        <label className="span2">
          <span className="lbl">Scanner shielding credit (fraction, 0 = none) <InfoTip id="petGantry" /></span>
          <NumberInput value={q.gantryCredit} min={0} max={0.99} step={0.05} onChange={(v) => setQ({ gantryCredit: v ?? 0 })} />
        </label>
      </div>
      {w.errors.length ? (
        <p className="small error">{w.errors.join(' ')}</p>
      ) : (
        <p className="small">Weekly dose at 1 m: {w.text}</p>
      )}
      {w.warnings.map((x, i) => (
        <p key={i} className="small warn-text">
          ⚠ {x}
        </p>
      ))}
      <p className="small muted">
        Uptake room: time from injection 0, time here = uptake time t<sub>U</sub>, not voided. Scanner: time from injection = t<sub>U</sub>,
        time here = imaging time t<sub>I</sub>, voided (TG-108 Eq. 9). TG-108 takes no credit for the scanner gantry (most conservative);
        it estimates about 15% realistically, so enter a credit only with vendor data. Patients here at once is used only for the
        20 µSv-in-any-hour check for uncontrolled areas. For a syringe or vial in the hot lab, untick “Source is a patient”.
      </p>
    </div>
  );
}

/** Nuclear medicine location: nuclide, activity, time from administration, time here, excretion, self-attenuation. */
function NmFields({ s, project, set }: { s: Source; project: Project; set: (fn: (s: Source) => Source) => void }) {
  const q = s.nm ?? defaultNmParams();
  const data = project.data.nm;
  const setQ = (patch: Partial<NmParams>) => set((x) => ({ ...x, nm: { ...(x.nm ?? q), ...patch } }));
  const N = s.NOverride ?? project.patientsPerWeek;
  const w = nmWeeklyAt1m(q, N, data);
  const n = data.nuclides[q.nuclide];
  const toMin = (h: number | null) => (h === null ? null : +(h * 60).toFixed(4));
  const pb = nmFit(data, q.nuclide, 'lead');
  return (
    <div className="special-fields">
      <div className="btn-row cbct-presets">
        <span className="small muted">Presets:</span>
        {NM_PRESETS.map((pr) => (
          <button key={pr.id} className="link" title={pr.help} onClick={() => setQ({ ...defaultNmParams(pr.id) })}>
            {pr.label}
          </button>
        ))}
      </div>
      <div className="grid2">
        <label>
          <span className="lbl">Radionuclide <InfoTip id="nmNuclide" /></span>
          <select
            value={q.nuclide}
            onChange={(e) => {
              const id = e.target.value as NmNuclideId;
              setQ({ nuclide: id, activityMBq: data.nuclides[id]?.typicalMBq ?? q.activityMBq });
            }}
          >
            {(Object.keys(data.nuclides) as NmNuclideId[]).map((id) => (
              <option key={id} value={id}>
                {data.nuclides[id].name} (T½ {data.nuclides[id].halfLifeH < 48 ? `${+data.nuclides[id].halfLifeH.toFixed(2)} h` : `${+(data.nuclides[id].halfLifeH / 24).toFixed(2)} d`})
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="lbl">Activity per patient (MBq) <InfoTip id="nmActivity" /></span>
          <NumberInput value={q.activityMBq} min={0} placeholder={`e.g. ${n?.typicalMBq ?? ''}`} onChange={(v) => setQ({ activityMBq: v })} />
        </label>
        <label>
          <span className="lbl">Time from administration to arrival (min) <InfoTip id="nmDelay" /></span>
          <NumberInput value={toMin(q.delayH)} min={0} placeholder="0" onChange={(v) => setQ({ delayH: (v ?? 0) / 60 })} />
        </label>
        <label>
          <span className="lbl">Time here per patient (min) <InfoTip id="nmDuration" /></span>
          <NumberInput value={toMin(q.durationH)} min={0} placeholder="e.g. 30" onChange={(v) => setQ({ durationH: v === null ? null : v / 60 })} />
        </label>
        <label>
          <span className="lbl">Patients/week here (blank = room N) <InfoTip id="nmPatients" /></span>
          <NumberInput
            value={s.NOverride}
            min={0}
            placeholder={project.patientsPerWeek ? `room N = ${project.patientsPerWeek}` : 'room N'}
            onChange={(v) => set((x) => ({ ...x, NOverride: v }))}
          />
        </label>
        <label>
          <span className="lbl">Patients here at once (hourly check) <InfoTip id="simultaneous" /></span>
          <NumberInput value={q.simultaneous} min={1} step={1} onChange={(v) => setQ({ simultaneous: Math.max(1, v ?? 1) })} />
        </label>
        <label>
          <span className="lbl">Fraction of activity remaining (excretion; 1 = no credit) <InfoTip id="nmVoidFraction" /></span>
          <NumberInput value={q.voidFraction} min={0} max={1} step={0.05} onChange={(v) => setQ({ voidFraction: v ?? 1 })} />
        </label>
        <label>
          <span className="lbl">Patient self-attenuation (transmission; 1 = none) <InfoTip id="nmBodyTransmission" /></span>
          <NumberInput value={q.bodyTransmission} min={0} max={1} step={0.05} onChange={(v) => setQ({ bodyTransmission: v ?? 1 })} />
        </label>
        <p className="small span2">
          Leave both at 1 (no credit, conservative) unless you have a cited source for this protocol, such as measured patient
          dose rates or published biokinetics.{' '}
          {WENDT_SELF_SHIELDING[q.nuclide] !== undefined && (
            <>
              Cited self-attenuation for {n?.name}: {WENDT_SELF_SHIELDING[q.nuclide]} (Wendt, AAPM 2020: whole-body S-value × mass vs ICRP 107
              penetrating energy; he measured 0.59 in 200 I-131 patients against 0.64 here).{' '}
              <button type="button" className="small" onClick={() => setQ({ bodyTransmission: WENDT_SELF_SHIELDING[q.nuclide]! })}>
                Use {WENDT_SELF_SHIELDING[q.nuclide]}
              </button>{' '}
            </>
          )}
          {(q.voidFraction < 1 || q.bodyTransmission < 1) && (
            <b>A credit is entered: cite its source in Project › Assumptions so it prints in the report.</b>
          )}
        </p>
        <label className="check span2">
          <input type="checkbox" checked={q.decay} onChange={(e) => setQ({ decay: e.target.checked })} />
          <span>Correct for decay during the stay (TG-108 Rₜ); untick to match CNSC REGDOC-2.5.6 hand calculations <InfoTip id="nmDecay" /></span>
        </label>
      </div>
      {w.errors.length ? <p className="small error">{w.errors.join(' ')}</p> : <p className="small">Weekly dose at 1 m: {w.text}</p>}
      {n && (
        <p className="small muted">
          {n.name}: {n.photons}. Γ {n.gamma > 0 ? `${n.gamma} µSv·m²/MBq·h` : 'not entered'}; lead TVL₁/TVL₂ {n.layers.lead?.tvl1 ?? '—'}/
          {n.layers.lead?.tvl2 ?? '—'} mm, concrete {n.layers.concrete?.tvl1 ?? '—'}/{n.layers.concrete?.tvl2 ?? '—'} mm ({n.ref}).
          {pb.basis === 'mc' ? ' Monte Carlo fits (Oumano et al. 2025) are in use for this nuclide.' : ''}
        </p>
      )}
      <p className="small muted">
        Injection room: time from administration 0. Waiting / uptake: from administration, for the wait. Camera: time from
        administration = the wait, time here = imaging time. Γ is for an unshielded point source; leave excretion and
        self-attenuation at 1 unless you have measured or published values for the protocol (both are conservative at 1). For a
        syringe, vial or capsule in the hot lab, enter its activity and the time it is out of its shield.
      </p>
    </div>
  );
}

/** CBCT protocols: scans per week × vendor scatter at 1 m per scan (AAPM TG-261; HPA-RPD-065). */
function CbctFields({ s, set }: { s: Source; set: (fn: (s: Source) => Source) => void }) {
  const rows = s.cbct?.protocols ?? [];
  const setRows = (fn: (r: typeof rows) => typeof rows) => set((x) => ({ ...x, cbct: { protocols: fn(x.cbct?.protocols ?? []) } }));
  const setRow = (id: string, patch: Partial<(typeof rows)[number]>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const w = cbctWeeklyAt1m(s.cbct);
  return (
    <div className="map-assign">
      <div className="small">
        <b>Protocols</b> (scans per week · vendor’s maximum scatter at 1 m, µGy per scan) <InfoTip id="cbctProtocols" />
      </div>
      {rows.map((r) => (
        <div key={r.id} className="map-row cbct-row">
          <input type="text" value={r.name} placeholder="Protocol / FOV" onChange={(e) => setRow(r.id, { name: e.target.value })} />
          <NumberInput value={r.scansPerWeek} min={0} placeholder="scans/wk" onChange={(v) => setRow(r.id, { scansPerWeek: v })} />
          <NumberInput value={r.uGyPerScan} min={0} placeholder="µGy/scan at 1 m" onChange={(v) => setRow(r.id, { uGyPerScan: v })} />
          <button className="icon" onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))}>
            ✕
          </button>
        </div>
      ))}
      <div className="btn-row cbct-presets">
        <button className="link" onClick={() => setRows((rs) => [...rs, { id: uid(), name: `Protocol ${rs.length + 1}`, scansPerWeek: null, uGyPerScan: null }])}>
          ＋ add protocol
        </button>
        {HPA_WORKLOADS.map((h) => (
          <button
            key={h.scansPerWeek}
            className="link"
            title={`One protocol: ${h.scansPerWeek} scans/week at ${HPA_UNKNOWN_SCANNER.uGyPerScan} µGy per scan (HPA-RPD-065 unknown-scanner default)`}
            onClick={() =>
              setRows(() => [{ id: uid(), name: 'All scans (HPA default)', scansPerWeek: h.scansPerWeek, uGyPerScan: HPA_UNKNOWN_SCANNER.uGyPerScan }])
            }
          >
            {h.label}
          </button>
        ))}
      </div>
      {!w.errors.length && <p className="small">Weekly scatter at 1 m: {w.text}</p>}
      <p className="small muted">
        Use the maximum horizontal scatter at 1 m from the vendor’s data for each field of view / protocol. HPA-RPD-065 reports
        2.3–40 µGy per scan (80–120 kV) and suggests 40 µGy at 120 kV when the scanner is unknown. Floor and ceiling use the same value
        unless you switch to an elevation scatter map.
      </p>
    </div>
  );
}

/** Bone densitometry: scatter rate at 1 m × beam-on time per week (NCRP 147 Sec. 5.7). */
function DexaFields({ s, project, set }: { s: Source; project: Project; set: (fn: (s: Source) => Source) => void }) {
  const q = s.dexa ?? defaultDexaParams();
  const setQ = (fn: (q: DexaParams) => DexaParams) => set((x) => ({ ...x, dexa: fn(x.dexa ?? defaultDexaParams()) }));
  const setRow = (id: string, patch: Partial<DexaParams['exams'][number]>) => setQ((v) => ({ ...v, exams: v.exams.map((r) => (r.id === id ? { ...r, ...patch } : r)) }));
  const w = dexaWeeklyAt1m(q);
  const P = project.data.designGoals.uncontrolled;
  const Pc = project.data.designGoals.controlled;
  const kvps = [...new Set(project.data.kvpPrimary.map((k) => k.kvp))].filter((k) => k >= 50);
  const preset = DEXA_SCATTER_PRESETS.find((x) => x.beam === q.beam && x.mGyPerH === q.scatterMGyPerH && x.kvp === q.kvp);
  return (
    <div className="special-fields">
      <div className="grid2">
        <label>
          <span className="lbl">Beam <InfoTip id="dexaBeam" /></span>
          <select value={q.beam} onChange={(e) => setQ((v) => ({ ...v, beam: e.target.value as DexaParams['beam'] }))}>
            <option value="fan">Fan beam (or cone beam)</option>
            <option value="pencil">Pencil beam</option>
          </select>
        </label>
        <label>
          <span className="lbl">Scatter at 1 m during a scan (mGy/h) <InfoTip id="dexaScatter" /></span>
          <NumberInput value={q.scatterMGyPerH} min={0} onChange={(v) => setQ((x) => ({ ...x, scatterMGyPerH: v }))} placeholder="manufacturer’s value" />
        </label>
        <label>
          <span className="lbl">Highest tube potential (kVp) <InfoTip id="dexaKvp" /></span>
          <select value={q.kvp} onChange={(e) => setQ((v) => ({ ...v, kvp: parseInt(e.target.value) }))}>
            {!kvps.includes(q.kvp) && <option value={q.kvp}>{q.kvp} kVp</option>}
            {kvps.map((k) => (
              <option key={k} value={k}>
                {k} kVp
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="btn-row cbct-presets">
        {DEXA_SCATTER_PRESETS.map((x) => (
          <button key={x.id} className="link" title={x.source} onClick={() => setQ((v) => ({ ...v, beam: x.beam, scatterMGyPerH: x.mGyPerH, kvp: x.kvp }))}>
            {x.label}
          </button>
        ))}
      </div>
      {preset && <p className="small muted">{preset.source}</p>}
      <div className="map-assign">
        <div className="small">
          <b>Exams</b> (exams per week · scan time per exam, s) <InfoTip id="dexaExams" />
        </div>
        {q.exams.map((r) => (
          <div key={r.id} className="map-row cbct-row">
            <input type="text" value={r.name} placeholder="Exam" onChange={(e) => setRow(r.id, { name: e.target.value })} />
            <NumberInput value={r.perWeek} min={0} placeholder="exams/wk" onChange={(v) => setRow(r.id, { perWeek: v })} />
            <NumberInput value={r.scanSeconds} min={0} placeholder="scan time (s)" onChange={(v) => setRow(r.id, { scanSeconds: v })} />
            <button className="icon" onClick={() => setQ((v) => ({ ...v, exams: v.exams.filter((x) => x.id !== r.id) }))}>
              ✕
            </button>
          </div>
        ))}
        <div className="btn-row cbct-presets">
          <button className="link" onClick={() => setQ((v) => ({ ...v, exams: [...v.exams, { id: uid(), name: `Exam ${v.exams.length + 1}`, perWeek: null, scanSeconds: null }] }))}>
            ＋ add exam
          </button>
          <button
            className="link"
            title="NCRP 147 Sec. 5.7 example: 60 patients per week, a spine and a hip scan each, 15 s per scan"
            onClick={() =>
              setQ((v) => ({
                ...v,
                exams: [
                  { id: uid(), name: 'AP spine', perWeek: 60, scanSeconds: 15 },
                  { id: uid(), name: 'Hip (femur)', perWeek: 60, scanSeconds: 15 },
                ],
              }))
            }
          >
            NCRP 147 example (60 patients/wk, spine + hip, 15 s each)
          </button>
        </div>
      </div>
      {!w.errors.length && (
        <div className="small">
          <p>Weekly scatter at 1 m: {w.text}.</p>
          <p>
            That is <b>{+((w.kermaAt1m / P) * 100).toPrecision(2)}%</b> of the uncontrolled design goal ({P} mGy/wk) at 1 m from the scan
            centre.{' '}
            {w.kermaAt1m <= P
              ? 'At or below the goal even at 1 m with full occupancy, so no structural shielding is needed for any barrier (NCRP 147 Sec. 5.7).'
              : `Unshielded scatter falls below the uncontrolled goal (T = 1) beyond ${dexaClearDistanceM(w.kermaAt1m, P).toFixed(1)} m, and below the controlled goal (${Pc} mGy/wk) beyond ${dexaClearDistanceM(w.kermaAt1m, Pc).toFixed(1)} m. Closer barriers are calculated on the Barriers tab.`}
          </p>
        </div>
      )}
      <p className="small muted">
        Use the manufacturer’s scattered air-kerma rate at 1 m and its scan times for the protocols the facility will use (it may
        choose longer scans than the minimum). Pencil-beam scans take much longer than fan-beam scans, so enter their own times. Transmission:{' '}
        {sourceFitLabel(s, project.data)}.
      </p>
    </div>
  );
}

function ScatterMapsCard({
  project,
  update,
  activeImage,
  onMapTool,
}: {
  project: Project;
  update: (fn: (p: Project) => Project) => void;
  activeImage: PlanImage | undefined;
  onMapTool: (imageId: string, tool: 'mapAxis' | 'mapPoint') => void;
}) {
  const maps = project.images.filter((i) => i.kind === 'scatter');
  const anyMapSource = project.sources.some((s) => s.method === 'map');
  if (!maps.length && !anyMapSource && project.roomType === 'rad') return null;
  const setMap = (id: string, patch: Partial<ScatterMapData>) =>
    update((p) => ({ ...p, images: p.images.map((i) => (i.id === id ? { ...i, scatter: { ...(i.scatter ?? newScatterMap()), ...patch } } : i)) }));
  return (
    <div className="card">
      <div className="card-title">Manufacturer scatter maps</div>
      {!maps.length && (
        <p className="small muted">
          Optional: use the vendor’s isodose (scatter) plots instead of, or to check, the NCRP 147 method. Add the plot as a drawing
          (＋ Add image / PDF), set its type to <b>Scatter map (vendor)</b> in the toolbar, and set its scale. Then come back here
          to mark the isocenter and click contour points. Finally, set a source’s calculation method to “Manufacturer scatter map(s)”.
        </p>
      )}
      {maps.map((img) => {
        const sc = img.scatter ?? newScatterMap();
        const prof = mapProfile(img);
        const isActive = activeImage?.id === img.id;
        return (
          <div key={img.id} className="map-card">
            <div className="map-card-head">
              <b>{img.name}</b>
              <span className={`badge ${'error' in prof ? 'err' : 'ok'}`}>{'error' in prof ? 'setup needed' : `${sc.points.length} points`}</span>
            </div>
            <div className="grid2">
              <label>
                View
                <select value={sc.view} onChange={(e) => setMap(img.id, { view: e.target.value as ScatterMapData['view'] })}>
                  <option value="plan">Plan (top view) – walls</option>
                  <option value="elevation">Elevation (side view) – floor/ceiling</option>
                </select>
              </label>
              <label>
                Contour values
                <div className="inline">
                  <select value={sc.valueUnit} onChange={(e) => setMap(img.id, { valueUnit: e.target.value as ScatterMapData['valueUnit'] })}>
                    <option value="nGy">nGy</option>
                    <option value="µGy">µGy</option>
                    <option value="mGy">mGy</option>
                  </select>
                  <input value={sc.perUnit} onChange={(e) => setMap(img.id, { perUnit: e.target.value })} placeholder="per scan" />
                </div>
              </label>
              <label className="check small">
                <input type="checkbox" checked={sc.mirrorLR} onChange={(e) => setMap(img.id, { mirrorLR: e.target.checked })} /> Symmetric left/right of table axis
              </label>
              <label className="check small">
                <input type="checkbox" checked={sc.mirrorFB} onChange={(e) => setMap(img.id, { mirrorFB: e.target.checked })} /> Symmetric front/back of gantry
              </label>
            </div>
            <div className="btn-row">
              <button disabled={!isActive || !img.scale} title={!img.scale ? 'Set the scale on this map first' : !isActive ? 'Open this map’s tab first' : ''} onClick={() => onMapTool(img.id, 'mapAxis')}>
                {sc.origin ? 'Re-mark' : 'Mark'} isocenter &amp; axis
              </button>
              <button disabled={!isActive || !sc.origin} onClick={() => onMapTool(img.id, 'mapPoint')}>
                Add contour points
              </button>
              {sc.points.length > 0 && (
                <button className="link" onClick={() => confirm(`Remove all ${sc.points.length} points?`) && setMap(img.id, { points: [] })}>
                  clear points
                </button>
              )}
            </div>
            {!isActive && <p className="small muted">Open the “{img.name}” tab to edit it.</p>}
            {'error' in prof ? (
              <p className="small warn-text">{prof.error}</p>
            ) : (
              <table className="dtable map-prof">
                <tbody>
                  <tr>
                    <th>Angle from table axis</th>
                    {[0, 45, 90, 135, 180].map((a) => (
                      <th key={a}>{a}°</th>
                    ))}
                  </tr>
                  <tr>
                    <td>Kerma at 1 m ({sc.valueUnit} {sc.perUnit})</td>
                    {[0, 45, 90, 135, 180].map((a) => (
                      <td key={a}>{+(profileAt(prof, (a * Math.PI) / 180) / { nGy: 1e-6, µGy: 1e-3, mGy: 1 }[sc.valueUnit]).toPrecision(3)}</td>
                    ))}
                  </tr>
                </tbody>
              </table>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Views per patient for a DBT source (Yang 2017, Table 9 view categories). */
function DbtMixEditor({ s, project, set }: { s: Source; project: Project; set: (fn: (s: Source) => Source) => void }) {
  const mix = s.dbtMix ?? DBT_MIX_PRESETS[0].mix;
  const d = project.data.dbt;
  const preset = DBT_MIX_PRESETS.find((p) => JSON.stringify(p.mix) === JSON.stringify(mix));
  return (
    <div className="special-fields">
      <div className="grid2">
        <label className="span2">
          <span className="lbl">Exam mix (views per patient) <InfoTip id="dbtMix" /></span>
          <select
            value={preset?.id ?? 'custom'}
            onChange={(e) => {
              const p = DBT_MIX_PRESETS.find((x) => x.id === e.target.value);
              if (p) set((x) => ({ ...x, dbtMix: { ...p.mix } }));
            }}
          >
            {DBT_MIX_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
            <option value="custom">Custom…</option>
          </select>
        </label>
        {(Object.keys(DBT_VIEW_LABELS) as (keyof DbtMix)[]).map((k) => (
          <label key={k}>
            {DBT_VIEW_LABELS[k]} <span className="muted">({d.perView[k]} mGy/view)</span>
            <NumberInput value={mix[k]} min={0} step={0.1} onChange={(v) => set((x) => ({ ...x, dbtMix: { ...mix, [k]: v ?? 0 } }))} />
          </label>
        ))}
      </div>
      <p className="small muted">
        Walls/doors: <b>{+dbtPerPatient(mix, d.perView).toPrecision(3)} mGy/patient</b> at 1 m. Floor {d.floorPerPatient}, ceiling{' '}
        {d.ceilingPerPatient} mGy/patient. “Toward” means oblique views with the beam toward the barrier. With MLOs split ±45°,
        half of them face any side wall, and the paper conservatively applies the toward value to every wall/door.
      </p>
    </div>
  );
}

/** NCRP 145 dental unit settings. */
function DentalFields({ s, set }: { s: Source; set: (fn: (s: Source) => Source) => void }) {
  const d = s.dental ?? defaultDentalParams('intraoral');
  const setD = (patch: Partial<DentalParams>) => set((x) => ({ ...x, dental: { ...(x.dental ?? d), ...patch } }));
  const [calc, setCalc] = useState({ images: '', mas: '' });
  const presets = DENTAL_WORKLOADS.filter((w) => w.unit === d.unit);
  const kw = kermaPerWorkload(d.kvp, d.waveform);
  const at1 = dentalAt1m(d, 0);
  return (
    <div className="special-fields">
      <div className="grid2">
        <label>
          <span className="lbl">Unit type <InfoTip id="dentalUnit" /></span>
          <select
            value={d.unit}
            onChange={(e) => {
              const unit = e.target.value as DentalParams['unit'];
              setD({ unit, leakageMa: defaultDentalParams(unit).leakageMa });
            }}
          >
            <option value="intraoral">Intraoral</option>
            <option value="pano">Panoramic / cephalometric (secondary only)</option>
          </select>
        </label>
        <label>
          <span className="lbl">Generator <InfoTip id="dentalGenerator" /></span>
          <select value={d.waveform} onChange={(e) => setD({ waveform: e.target.value as DentalParams['waveform'] })}>
            <option value="cp">Constant potential / high frequency (DC)</option>
            <option value="1ph">Single phase (self-rectified)</option>
          </select>
        </label>
        <label>
          <span className="lbl">Highest clinical kVp <InfoTip id="dentalKvp" /></span>
          <NumberInput value={d.kvp} min={50} max={150} step={1} onChange={(v) => v !== null && setD({ kvp: v })} />
        </label>
        <label>
          <span className="lbl">Workload (mA·min / week) <InfoTip id="dentalWorkload" /></span>
          <NumberInput value={d.workload} min={0} step={0.1} placeholder="required" onChange={(v) => setD({ workload: v })} />
        </label>
      </div>
      <div className="dental-wl small">
        <span className="muted">Workload from</span>
        <select
          value=""
          onChange={(e) => {
            const row = presets[parseInt(e.target.value)];
            if (!row) return;
            const w = presetWorkload(row, d.kvp);
            // Table F.3 intraoral values assume single phase; constant potential needs about 1/3 less
            const v = d.unit === 'intraoral' && d.waveform === 'cp' ? +(w.value * (2 / 3)).toFixed(2) : w.value;
            setD({ workload: v });
          }}
        >
          <option value="">Table F.3 estimate…</option>
          {presets.map((r, i) => (
            <option key={i} value={i}>
              {r.label}: {presetWorkload(r, d.kvp).value} mA·min/wk at {presetWorkload(r, d.kvp).kvpUsed} kVp
            </option>
          ))}
        </select>
        <span className="muted">or</span>
        <input className="tiny" placeholder="images/wk" value={calc.images} onChange={(e) => setCalc((c) => ({ ...c, images: e.target.value }))} />
        <span>×</span>
        <input className="tiny" placeholder="mAs each" value={calc.mas} onChange={(e) => setCalc((c) => ({ ...c, mas: e.target.value }))} />
        <button
          className="link"
          disabled={!(parseFloat(calc.images) > 0 && parseFloat(calc.mas) > 0)}
          onClick={() => setD({ workload: +((parseFloat(calc.images) * parseFloat(calc.mas)) / 60).toFixed(2) })}
        >
          ÷ 60 → use
        </button>
      </div>
      {d.unit === 'intraoral' && d.waveform === 'cp' && (
        <p className="small muted">Table F.3 intraoral estimates assume single phase, E-speed film and a 40 cm cone; for constant potential they are reduced by 1/3 here. Scale for receptor speed (double for D-speed).</p>
      )}
      <div className="grid2">
        {d.unit === 'intraoral' && (
          <label>
            <span className="lbl">Patient + receptor transmission a<sub>pt</sub> <InfoTip id="dentalApt" /></span>
            <NumberInput value={d.apt} min={0} max={1} step={0.01} onChange={(v) => v !== null && setD({ apt: v })} />
          </label>
        )}
        <label>
          <span className="lbl">Leakage limit <InfoTip id="dentalLeakage" /></span>
          <select value={d.leakage} onChange={(e) => setD({ leakage: e.target.value as DentalParams['leakage'] })}>
            <option value="us">U.S. 0.876 mGy/h (0.1 R/h) at 1 m</option>
            <option value="iec">IEC 0.25 mGy/h at 1 m</option>
          </select>
        </label>
        <label>
          <span className="lbl">Effective leakage current (mA) <InfoTip id="dentalLeakageMa" /></span>
          <NumberInput value={d.leakageMa} min={0.01} step={0.05} onChange={(v) => v !== null && v > 0 && setD({ leakageMa: v })} />
        </label>
        <label>
          <span className="lbl">Scattering angle (°) <InfoTip id="dentalScatterAngle" /></span>
          <NumberInput value={d.scatterAngle} min={30} max={150} step={5} onChange={(v) => v !== null && setD({ scatterAngle: v })} />
        </label>
        <label>
          <span className="lbl">Field area (cm²) at distance (m) <InfoTip id="dentalField" /></span>
          <div className="inline">
            <NumberInput value={d.fieldCm2} min={1} step={1} onChange={(v) => v !== null && setD({ fieldCm2: v })} />
            <NumberInput value={d.fieldDistM} min={0.1} step={0.05} onChange={(v) => v !== null && v > 0 && setD({ fieldDistM: v })} />
          </div>
        </label>
      </div>
      <p className="small muted">
        Effective leakage current = maximum tube current × duty factor (NCRP 145 Sec. F.2.1.5: e.g. 7 mA × 1/30 = 0.23 mA for an intraoral
        head; panoramic heads typically 15 mA × 1/20). Defaults follow NCRP 145 Tables F.5–F.10: 0.5 mA, 46 cm² at 40 cm (long cone), 90°.
        a<sub>pt</sub> is 0.05–0.125 for 50–100 kVp (Fig. F.4); 0.1 is typical.
      </p>
      <p className="small">
        K<sub>W</sub> = {kw.toFixed(3)} mGy per mA·min at 1 m (Eq. {d.waveform === '1ph' ? 'F.9' : 'F.8'}).
        {d.workload ? (
          <>
            {' '}
            At 1 m per week: {d.unit === 'intraoral' ? <>primary {(kw * d.workload * d.apt).toPrecision(3)} × U, </> : null}scatter{' '}
            {at1.scatter.toPrecision(3)} + leakage {at1.leakage.toPrecision(3)} mGy × (1 − U).
          </>
        ) : null}
      </p>
    </div>
  );
}
