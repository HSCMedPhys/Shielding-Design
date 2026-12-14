import { computeBarrier, measurementLengthM } from '../calc';
import { doseUnit, roomTypeInfo, usesPatientWorkload } from '../project';
import { sourceFit, sourceFitLabel } from '../calc';
import { ctWeeklyAt1m } from '../ct';
import { cbctWeeklyAt1m } from '../cbct';
import { defaultPetParams, HIGH_ENERGY_PET, petWeeklyAt1m } from '../pet';
import { defaultNmParams, nmWeeklyAt1m, WENDT_REF, WENDT_SELF_SHIELDING } from '../nm';
import { defaultDexaParams, dexaClearDistanceM, dexaWeeklyAt1m } from '../dexa';
import type { Source } from '../types';
import { builtInValueNotes, concreteScale, isTableFit, isTvlFit, isSecondaryOnly, materialName, MATERIALS, STD_CONCRETE_PCF, TABLE_REFS } from '../ncrp147';
import type { Project } from '../types';
import { formatLength, formatLengthDual, formatThicknessMm, isImperial } from '../units';
import Overlay from './Annotations';
import { PlanFigure } from './ShieldingPlan';
import { cssString, FONT_STACKS, onColor, shade } from '../branding';
import { distanceGuidance } from './BarriersPanel';
import { storyHeight } from '../geometry';
import type { Barrier } from '../types';
import type { BarrierResult, ContributionResult } from '../calc';
import { ANNUAL_PUBLIC_CITE, HOURLY_LIMIT_CITE, PUBLIC_LIMITS_REFERENCE, validPercent } from '../regs';
import { fmtT, sci } from './inputs';

const KIND_LABEL = { plan: 'Floor plan', elevation: 'Elevation', section: 'Section', scatter: 'Manufacturer scatter map', other: 'Drawing' };

export default function Report({ project, onClose }: { project: Project; onClose: () => void }) {
  const p = project;
  const unit = p.displayUnit;
  const br = p.branding;
  const headerLeft = [br.companyName, p.info.title].filter(Boolean).join(' — ');
  const headerRight = [p.info.facility, p.info.room, p.info.reportNumber].filter(Boolean).join(' · ');
  const footerLeft = [br.website, br.phone].filter(Boolean).join(' · ');
  const pageCss = `@media print {
  @page {
    size: letter;
    margin: 0.75in 0.6in 0.7in;
    @top-left { content: ${cssString(headerLeft)}; font-size: 8pt; color: #555; }
    @top-right { content: ${cssString(headerRight)}; font-size: 8pt; color: #555; }
    @bottom-left { content: ${cssString(footerLeft)}; font-size: 8pt; color: #555; }
    @bottom-right { content: "Page " counter(page) " of " counter(pages); font-size: 8pt; color: #555; }
  }
  @page :first {
    margin: 0;
    @top-left { content: none; } @top-right { content: none; } @bottom-left { content: none; } @bottom-right { content: none; }
  }
}`;
  const results = p.barriers.map((b) => computeBarrier(b, p));
  const isSpecial = (s: Source | null | undefined) =>
    !!s && (s.method === 'ctDlp' || s.method === 'map' || s.method === 'dental' || s.method === 'cbct' || s.method === 'dexa' || s.method === 'pet' || s.method === 'nm');
  const usedDists = new Set(results.flatMap((r) => r.contributions.filter((c) => !isSpecial(c.source)).map((c) => c.contribution.distribution)));
  const usedSources = p.sources.filter((s) => p.barriers.some((b) => b.contributions.some((c) => c.sourceId === s.id)));
  const usedMats = new Set(p.barriers.flatMap((b) => [b.material, ...b.existing.map((l) => l.material)]));
  const anyPrimary = p.barriers.some((b) => b.contributions.some((c) => c.kind === 'primary'));
  const dentalSources = p.sources.filter((s) => s.method === 'dental');
  const anyDental = usedSourcesHas(p, (s) => s.method === 'dental');
  const anyNon147Dental = usedSourcesHas(p, (s) => s.method !== 'dental');
  const anyCbct = usedSourcesHas(p, (s) => s.method === 'cbct');
  const anyDexa = usedSourcesHas(p, (s) => s.method === 'dexa');
  const anyPet = usedSourcesHas(p, (s) => s.method === 'pet') || p.roomType === 'pet';
  const anyNm = usedSourcesHas(p, (s) => s.method === 'nm') || p.roomType === 'nm';
  const anyNcrpWorkload = p.sources.some((s) => !s.method || s.method === 'ncrp');
  const du = doseUnit(p);
  const any147 = usedDists.size > 0 || usedSourcesHas(p, (s) => s.method === 'ctDlp' || s.method === 'map' || s.method === 'cbct' || s.method === 'dexa');
  const nonStdConcrete = p.barriers.some(
    (b) =>
      (b.material === 'concrete' && b.concreteDensityPcf && b.concreteDensityPcf !== STD_CONCRETE_PCF) ||
      b.existing.some((l) => l.material === 'concrete' && l.densityPcf && l.densityPcf !== STD_CONCRETE_PCF),
  );
  const methods = [
    ...(any147 ? ['NCRP Report No. 147'] : []),
    ...(anyDental ? ['NCRP Report No. 145'] : []),
    ...(anyCbct ? ['AAPM TG-261'] : []),
    ...(anyPet || anyNm ? ['AAPM TG-108'] : []),
    ...(anyNm ? ['CNSC REGDOC-2.5.6'] : []),
  ];
  const methodLabel = `${methods.length ? methods.join(' / ') : 'NCRP Report No. 147'} methodology`;
  const incomplete = results.filter((r) => !r.ok);
  const userAssumptions = p.assumptions
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
  const dual = (m: number) => formatLengthDual(m, unit);

  return (
    <div className="report-overlay">
      <div className="report-toolbar no-print">
        <button onClick={onClose}>← Back to editor</button>
        <button className="primary" onClick={() => window.print()}>
          Print / Save as PDF
        </button>
        <span className="muted small">Tip: in the print dialog choose “Save as PDF”, and turn on “Background graphics”.</span>
      </div>
      <div
        className="report"
        style={
          {
            '--brand': br.primary,
            '--brand-dark': shade(br.primary, 0.28),
            '--brand-on': onColor(shade(br.primary, 0.28)),
            '--band-on': onColor(br.primary),
            '--accent': br.accent,
            fontFamily: FONT_STACKS[br.font].css,
          } as React.CSSProperties
        }
      >
        <style>{pageCss}</style>
        <section className={`rpt-coverpage cover-${br.coverStyle ?? 'band'}`}>
          <div className="cp-band">
            {(() => {
              const band = (br.coverStyle ?? 'band') === 'band';
              const logo = band ? (br.logoOnDark ?? br.logo) : br.logo;
              return (
                <>
                  {logo && <img className={`cp-logo ${band && !br.logoOnDark ? 'boxed' : ''}`} src={logo} alt={br.companyName || 'logo'} />}
                  {(!logo || br.tagline) && (
                    <div className="cp-company">
                      {!logo && br.companyName && <div className="cp-name">{br.companyName}</div>}
                      {br.tagline && <div className="cp-tagline">{br.tagline}</div>}
                    </div>
                  )}
                </>
              );
            })()}
          </div>
          <div className="cp-title">
            <div className="cp-kicker">Radiation Shielding Design Report</div>
            <h1>{p.info.title || 'X-Ray Shielding Design Report'}</h1>
            <div className="cp-sub">
              {roomTypeInfo(p.roomType).label} · {methodLabel}
            </div>
          </div>
          <table className="kv cp-kv">
            <tbody>
              {(
                [
                  ['Facility', p.info.facility],
                  ['Address', p.info.address],
                  ['Room', p.info.room],
                  ['Prepared for', p.info.client],
                  ['Equipment', p.info.equipment],
                  ['Prepared by', [p.info.preparedBy, p.info.credentials].filter(Boolean).join(', ')],
                  ['Report no.', p.info.reportNumber],
                  ['Date', p.info.date],
                ] as const
              )
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <tr key={k}>
                    <th>{k}</th>
                    <td>{v}</td>
                  </tr>
                ))}
            </tbody>
          </table>
          {!p.data.verification.verified && (
            <div className="rpt-alert">
              DRAFT — The NCRP 147 data tables used in this calculation have not been marked as verified. These results
              must not be used for construction until they have been verified.
            </div>
          )}
          {incomplete.length > 0 && (
            <div className="rpt-alert">
              {incomplete.length} barrier(s) have incomplete inputs and show no result: {incomplete.map((r) => r.barrier.name).join(', ')}.
            </div>
          )}
          <div className="cp-spacer" />
          <div className="cp-foot">
            <div>{[br.companyName, br.address].filter(Boolean).join(' · ')}</div>
            <div>{[br.phone, br.email, br.website].filter(Boolean).join(' · ')}</div>
            {br.footerNote && <div className="cp-note">{br.footerNote}</div>}
          </div>
        </section>
        <header className="rpt-cover">
          <p>
            {anyPet || anyNm ? (
              <>
                This report gives structural shielding recommendations for a {roomTypeInfo(p.roomType).phrase} facility, calculated with the
                methods of AAPM Task Group 108, <i>PET and PET/CT Shielding Requirements</i> (Med Phys 2006;33:4–15)
                {anyNm
                  ? '; single-photon and therapy nuclides with the same patient-source model and the effective dose rate constants and tenth-value layers of the CNSC Radionuclide Information Booklet (CNSC REGDOC-2.5.6 method)'
                  : ''}
                {usedSourcesHas(p, (s) => s.method === 'ctDlp' || s.method === 'map')
                  ? '; the CT component per NCRP Report No. 147, Structural Shielding Design for Medical X-Ray Imaging Facilities (2004)'
                  : ''}
                .
              </>
            ) : (
            <>
            This report gives structural shielding recommendations for a {roomTypeInfo(p.roomType).phrase} x-ray room, calculated with the
            methods of{' '}
            {anyDental && !anyNon147Dental ? (
              <>
                NCRP Report No. 145, <i>Radiation Protection in Dentistry</i> (2004), Appendix F, with the shielding design goals of NCRP Report
                No. 147 (2004).
              </>
            ) : (
              <>
                NCRP Report No. 147, <i>Structural Shielding Design for Medical X-Ray Imaging Facilities</i> (2004)
                {anyDental ? '; dental units per NCRP Report No. 145, Appendix F' : ''}
                {anyCbct ? '; cone-beam CT per AAPM TG-261 (2023) and HPA-RPD-065 (2010), from the vendor’s scatter data' : ''}
                {anyDexa ? '; bone densitometry (DXA) per NCRP 147 Sec. 5.7, from the manufacturer’s scatter rate and scan times' : ''}.
              </>
            )}
            </>
            )}
          </p>
        </header>

        <section>
          <h2>1. Shielding recommendations</h2>
          <table className="rpt-table">
            <thead>
              <tr>
                <th>Barrier</th>
                <th>Adjacent area</th>
                <th>T</th>
                <th>P ({du}/wk)</th>
                <th>Existing credited</th>
                <th>Required (calculated)</th>
                <th>Recommended</th>
              </tr>
            </thead>
            <tbody>
              {results.map((r) => (
                <tr key={r.barrier.id}>
                  <td>
                    <b>{r.barrier.name}</b>
                  </td>
                  <td>
                    {r.barrier.adjacentArea || '—'} ({r.barrier.controlled ? 'controlled' : 'uncontrolled'})
                  </td>
                  <td>{fmtT(r.T)}</td>
                  <td>{r.P}</td>
                  <td>
                    {r.barrier.existing.filter((l) => l.mm > 0).length
                      ? r.barrier.existing
                          .filter((l) => l.mm > 0)
                          .map((l) => `${formatThicknessMm(l.mm, unit, 0)} ${materialName(l.material).toLowerCase()}`)
                          .join('; ')
                      : '—'}
                  </td>
                  <td>
                    {r.ok
                      ? r.requiredMm! > 0
                        ? `${formatThicknessMm(r.requiredMm!, unit)} ${materialName(r.barrier.material).toLowerCase()}`
                        : 'None'
                      : 'Incomplete'}
                  </td>
                  <td>
                    <b>{r.ok ? r.recommendation?.label : '—'}</b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {p.images
            .filter((img) => results.some((r) => r.barrier.geometry?.imageId === img.id))
            .map((img) => (
              <PlanFigure
                key={img.id}
                image={img}
                results={results}
                caption={`Shielding plan — ${KIND_LABEL[img.kind].toLowerCase()}: ${img.name}. Barriers are colored by the recommended shielding.`}
                fileBase={`Shielding plan - ${[p.info.facility, p.info.room, img.name].filter(Boolean).join(' - ')}`}
              />
            ))}
          {results.some((r) => !r.barrier.geometry) && p.images.length > 0 && (
            <p className="small muted">
              Not drawn on a plan: {results.filter((r) => !r.barrier.geometry).map((r) => r.barrier.name).join(', ')}.
            </p>
          )}
          {p.constructionNotes.some((n) => n.include) ? (
            <>
              <h3>Construction notes</h3>
              <ol className="rpt-notes">
                {p.constructionNotes
                  .filter((n) => n.include)
                  .map((n) => (
                    <li key={n.id}>
                      {n.title && <b>{n.title}. </b>}
                      {n.text}
                    </li>
                  ))}
              </ol>
            </>
          ) : (
            <p className="small">
              Shielding must extend from the floor to at least 2.1 m (7 ft) above the floor unless a greater height is noted. Lead in
              doors, frames, penetrations and joints must provide protection equal to the adjacent barrier.
            </p>
          )}
        </section>

        <section>
          <h2>2. Design basis &amp; assumptions</h2>
          <ol className="assumptions">
            {anyPet || anyNm ? (
              <li>
                Shielding design goals (effective dose, AAPM TG-108 and {ANNUAL_PUBLIC_CITE}): uncontrolled areas P ={' '}
                {p.data.designGoals.uncontrolled} mSv/week (1 mSv/year to members of the public); controlled areas P ={' '}
                {p.data.designGoals.controlled} mSv/week (5 mSv/year, ALARA). Uncontrolled areas are also checked against 0.02 mSv in
                any one hour ({HOURLY_LIMIT_CITE}), with no occupancy factor and with every patient location at its worst hour at
                once. {usedSourcesHas(p, (s) => s.method === 'ctDlp' || s.method === 'map') ? `CT air kerma (NCRP 147, mGy) is added to the ${anyPet ? 'PET' : 'nuclear medicine'} dose as if 1 mGy = 1 mSv, which is conservative.` : ''}
              </li>
            ) : (
            <li>
              Shielding design goals (air kerma): controlled areas P = {p.data.designGoals.controlled} mGy/week;
              uncontrolled areas P = {p.data.designGoals.uncontrolled} mGy/week ({TABLE_REFS.designGoals}). The uncontrolled-area
              goal keeps members of the public below 1 mSv/year ({ANNUAL_PUBLIC_CITE}).
            </li>
            )}
            {(!(anyPet || anyNm) || usedSourcesHas(p, (s) => s.method !== 'pet' && s.method !== 'nm')) && (
              <li>
                Uncontrolled areas are also checked against 0.02 mSv in any one hour ({HOURLY_LIMIT_CITE}), with no occupancy
                factor. For x-ray sources the busiest hour is taken as{' '}
                {validPercent(p.xrayBusiestHourPercent) ? `${p.xrayBusiestHourPercent}%` : '— (not entered; check not done)'} of
                the weekly workload, and air kerma is taken as dose (1 mGy = 1 mSv), which is conservative.
              </li>
            )}
            <li>
              {usesPatientWorkload(p) ? (
                <>
                  Workload: N = {p.patientsPerWeek ?? '—'} patients per week
                  {p.workloadNote ? ` (${p.workloadNote})` : ''}.
                  {anyNcrpWorkload
                    ? ` Per-patient unshielded air kerma at 1 m was taken from NCRP 147 workload distributions (${TABLE_REFS.kp1}; ${TABLE_REFS.ksec}).`
                    : ''}
                  {anyPet || anyNm ? ' PET and nuclear medicine sources use the activity and times listed for each source below.' : ''}
                </>
              ) : (
                <>
                  Workload: as listed for each source below{p.workloadNote ? ` (basis: ${p.workloadNote})` : ''}.
                </>
              )}
            </li>
            <li>Occupancy factors (T) were assigned per {TABLE_REFS.occupancy} unless otherwise noted.</li>
            <li>
              Distances are measured from the {anyPet || anyNm ? 'source (for PET and nuclear medicine, the patient or radioactive source)' : 'x-ray source'} to the nearest likely position of a person:
              <ul>
                <li>0.3 m (1 ft) beyond walls and doors;</li>
                <li>1.7 m (5 ft 7 in) above the floor of the room below;</li>
                <li>0.5 m (1 ft 8 in) above the floor of the room above.</li>
              </ul>
              Distances were measured on scaled drawings (Section 3), each scaled from a reference dimension. Where
              distances are “automatic”, they were measured from the source marker (patient point for secondary, tube
              focal spot for primary) to the nearest point on the barrier line drawn on the drawing, then adjusted as
              listed. For floors the line is drawn on the floor of the room below, less 1.7 m; for ceilings on the
              floor of the room above, plus 0.5 m.
              {p.barriers.some((b) => storyHeight(b) !== null) && (
                <>
                  {' '}
                  Where a floor-to-floor height (H) is listed for a floor or ceiling, the line is drawn on the floor of
                  this room and the source height above it (h) is measured or entered instead: the distance is h + H − 1.7 m
                  to the room below (H of the room below) and H − h + 0.5 m to the room above (H of this room).
                </>
              )}
            </li>
            {usedSources.length > 0 && (
              <li>
                Radiation sources (exam positions) in the room:
                <ul>
                  {usedSources.map((s) => (
                    <li key={s.id}>
                      <b>{s.name}</b>: <SourceBasis s={s} p={p} />
                    </li>
                  ))}
                </ul>
                Each barrier receives secondary radiation from every source, plus primary radiation where the beam is
                directed at it. All contributions are added together before the barrier thickness is solved (NCRP 147
                Sec. 5).
              </li>
            )}
            {anyDental && (
              <li>
                Dental units were calculated with the exact method of NCRP 145 Appendix F. Primary air kerma = K<sub>W</sub>(kVp) × W ×
                a<sub>pt</sub> × U / d² (Eq. F.11), with K<sub>W</sub> from Eq. F.8 (constant potential / high frequency) or F.9 (single
                phase), use factors from Table F.2 (side walls 0.4, back wall 0.2, front wall, floor and ceiling 0) and the patient and
                image-receptor transmission a<sub>pt</sub> (Fig. F.4). Scatter (Eq. F.12, F.13) and leakage (Eq. F.15) are calculated for
                the fraction (1 − U) of the workload not aimed at the barrier; the tube housing is assumed to just meet its leakage limit
                at the operating kVp, and leakage is attenuated exponentially with the high-attenuation half-value layer. Panoramic units
                contribute secondary radiation only. Transmission uses NCRP 145 Table F.4a or F.4b at the tabulated kVp at or above the
                operating kVp. Distances for secondary radiation are measured from the patient’s head; leakage is conservatively taken at
                the same distance.
                {dentalSources.some((s) => s.dental?.unit !== 'pano') &&
                  ' The floor and ceiling are treated as secondary barriers (U = 0); if the vertical-beam technique with a reclined patient is used, the floor is a primary barrier (NCRP 145 Sec. F.2.1.3.1) and should be added as such.'}
              </li>
            )}
            <li>
              {usedDists.size > 0 && (
                <>
                  Transmission through barriers is calculated with the Archer equation, using the NCRP 147 fit parameters
                  for the workload distribution in question ({TABLE_REFS.primaryFit}, {TABLE_REFS.secondaryFit}).{' '}
                </>
              )}
              Where a barrier receives more than one contribution, the barrier thickness is solved so that the sum of all
              contributions meets P/T.
            </li>
            {usedSources.some((s) => (!s.method || s.method === 'ncrp') && s.distribution === 'dbt') && (
              <li>
                Breast tomosynthesis (DBT) scatter was calculated from Yang et al. (2017): unshielded scatter air kerma at 1 m
                per view (CC, oblique-toward and oblique-away; 2D and 3D) × views per patient × patients per week, for walls and
                doors. The oblique-toward value (scatter peak about 25° from the central ray) is conservatively applied to every
                wall/door. Floor and ceiling use the per-patient values of Yang et al. (2016) ({p.data.dbt.floorPerPatient} and{' '}
                {p.data.dbt.ceilingPerPatient} mGy/patient at 1 m). Barrier transmission uses the DBT scatter fits of Yang et al.
                (2017, Table 8). These data were measured on a Hologic Selenia Dimensions system.
              </li>
            )}
            {usedSources.some((s) => s.method === 'ctDlp') && (
              <li>
                CT secondary radiation was estimated by the NCRP 147 method ({TABLE_REFS.ct}): scatter air kerma at 1 m per
                procedure = κ × DLP, with κ = {p.data.ct.kappaHead} cm⁻¹ (head) and {p.data.ct.kappaBody} cm⁻¹ × {p.data.ct.bodyFactor}{' '}
                (body), and a factor of {p.data.ct.contrastFactor} where contrast-enhanced repeats are included. Scatter is treated as
                isotropic about the isocenter, and barrier transmission uses the kVp fits stated for each source.
              </li>
            )}
            {anyCbct && (
              <li>
                Cone-beam CT (CBCT) was calculated as recommended by AAPM TG-261 (2023, Sec. 3), which applies the NCRP 147 method to the
                scanner’s own scatter data: weekly scatter air kerma at 1 m = Σ over protocols (scans per week × the vendor’s maximum
                horizontal scatter at 1 m per scan), inverse-squared from the isocenter to each barrier. The primary beam is intercepted by
                the detector, so only scatter is considered (HPA-RPD-065, Sec. 2.1). Where the vendor’s data were not available, HPA-RPD-065’s
                value for an unknown scanner (40 µGy per scan at 120 kV) was used. Scatter is treated as isotropic; for the floor and
                ceiling the horizontal-plane maximum is applied. Barrier transmission uses the kVp fits stated for each source.
              </li>
            )}
            {anyDexa && (
              <li>
                Bone densitometry (DXA) was calculated by the method of NCRP 147 Sec. 5.7. The pencil or fan beam from under the table is
                intercepted by the detector, so only scatter from the patient is considered: weekly scatter air kerma at 1 m = the
                manufacturer’s scattered air-kerma rate at 1 m during a scan × the beam-on time per week (Σ exams per week × scan time),
                inverse-squared from the scan centre to each barrier and treated as isotropic. NCRP 147 gives up to 0.04 mGy/h at 1 m for
                fan-beam and about 0.002 mGy/h for pencil-beam scanners, and notes (Sec. 2.2.9) that most units do not exceed 1 mGy per year
                at 1 m even at 2,500 patients per year, so structural shielding is not required in most cases. No attenuation data exist for
                these heavily filtered beams; as NCRP 147 recommends, transmission uses the asymptotic (high-attenuation) HVL at the unit’s
                highest kVp, here the NCRP 147 Table A.1 primary-beam fit taken to its limit B = e<sup>−αx</sup>, which overstates
                transmission and is conservative (wood, whose Table A.1 fit already lies above that limit, uses its full fit). No credit is taken for patient self-absorption, which makes patient scatter lower than the
                vendor’s phantom figure.
                {usedSources
                  .filter((s) => s.method === 'dexa')
                  .map((s) => {
                    const w = dexaWeeklyAt1m(s.dexa);
                    if (w.errors.length) return null;
                    const P = p.data.designGoals.uncontrolled;
                    return (
                      <span key={s.id}>
                        {' '}
                        {s.name}: {+w.kermaAt1m.toPrecision(3)} mGy/wk at 1 m, {+((w.kermaAt1m / P) * 100).toPrecision(2)}% of the uncontrolled design
                        goal of {P} mGy/wk
                        {w.kermaAt1m <= P
                          ? ', so no structural shielding is needed even at 1 m with full occupancy.'
                          : `; unshielded scatter is below that goal (T = 1) beyond ${dexaClearDistanceM(w.kermaAt1m, P).toFixed(1)} m from the scan centre.`}
                      </span>
                    );
                  })}
              </li>
            )}
            {anyPet && (
              <li>
                PET sources follow AAPM TG-108. The injected patient is the source, at every location where patients stay. Weekly dose at
                1 m = Γ<sub>p</sub> × patients/week × administered activity × e<sup>−0.693·t<sub>d</sub>/T½</sup> (decay from injection to
                arrival) × t × R<sub>t</sub> (decay during the stay t, TG-108 Eq. 1), × {p.data.pet.voidFraction} where the patient has
                voided before the scan. Γ<sub>p</sub> is the patient dose-rate constant, {p.data.pet.patientConstantF18} µSv·m²/MBq·h
                for F-18 (the {p.data.pet.nuclides.F18.gamma} µSv·m²/MBq·h constant with TG-108’s effective body absorption of {p.data.pet.bodyAbsorption}
                {p.data.pet.nuclides.F18.gamma === 0.148 ? '; 0.148 is the newer value used by Wendt (AAPM 2020) in place of TG-108’s 0.143, which rests on the superseded ANSI/ANS-6.1.1-1991' : ''});
                other nuclides use their Table II constant × (1 − {p.data.pet.bodyAbsorption}). The dose is inverse-squared from the patient
                to each occupied point and the doses from all locations are summed. Transmission uses the TG-108 Table V Archer fits to
                broad-beam 511 keV Monte Carlo data (lead, concrete at 2.35 g/cm³, and iron for steel); existing layers are converted to
                an equivalent thickness of the solved material, as in TG-108 Examples 4 and 5. No shielding by the scanner gantry is
                assumed unless stated for a source (TG-108’s conservative approach).
                {p.sources.some((s) => s.method === 'pet' && HIGH_ENERGY_PET.has(s.pet?.nuclide ?? 'F18')) &&
                  ' Nuclides with photons above 511 keV are not solved with the 511 keV data, which underestimate their shielding (TG-108; Wendt, AAPM 2020): their barriers use the nuclide’s own broad-beam first/second tenth-value layers (CNSC Radionuclide Information Booklet; CNSC REGDOC-2.5.6 Eq. 1).'}
              </li>
            )}
            {anyNm && (
              <li>
                Nuclear medicine sources (patients, syringes, vials or capsules of single-photon and therapy nuclides) use the same
                patient-source model as AAPM TG-108 with each nuclide’s own data. Weekly dose at 1 m = Γ × patients/week × activity ×
                fraction remaining after excretion × patient self-attenuation × e<sup>−0.693·t<sub>d</sub>/T½</sup> (decay from
                administration to arrival) × t × R<sub>t</sub> (decay during the stay, TG-108 Eq. 1, where applied). Γ is the effective dose
                rate at 1 m from an unshielded point source in the CNSC Radionuclide Information Booklet (ICRP 116 coefficients, photons
                above 15 keV), as used in CNSC REGDOC-2.5.6. Unless stated for a source, no credit is taken for excretion or for
                attenuation in the patient, which is conservative. The dose is inverse-squared from each source to each occupied point and
                all locations are summed. Transmission:{' '}
                {p.data.nm.basis === 'mc'
                  ? 'Archer fits to Monte Carlo broad-beam transmission of deep dose equivalent (Oumano et al., J Appl Clin Med Phys 2025;26:e70084, Table 2) for Tc-99m, I-131 and Lu-177; other nuclides use the Booklet’s tenth-value layers'
                  : 'the Booklet’s broad-beam first and second tenth-value layers (NIST attenuation with ANSI/ANS-6.4.3 buildup; concrete 2.3 g/cm³), B = 10^(−x/TVL₁) up to TVL₁ and a further factor of ten per TVL₂ beyond (REGDOC-2.5.6 Eq. 1)'}
                . Existing layers are converted to an equivalent thickness of the solved material. The 20 µSv-in-any-hour check for
                uncontrolled areas assumes every location is at its busiest hour at once.
              </li>
            )}
            {usedSources.some((s) => s.method === 'map') && (
              <li>
                For sources using manufacturer scatter (isodose) data, the vendor plots (Section 3) were digitized at
                the points shown. Each point was converted to air kerma at 1 m for its direction (K·r²), assuming
                inverse-square fall-off from the isocenter, and interpolated by angle from the table axis. For each barrier
                the highest kerma along the barrier line was used. Weekly kerma = map value × weekly workload in the
                map’s units. Where no map was available for a view, or no direction could be determined, the map maximum
                was applied in all directions.
              </li>
            )}
            {usedSources.some((s) => (!s.method || s.method === 'ncrp') && isSecondaryOnly(s.distribution)) && (
              <li>
                For{' '}
                {usedSources
                  .filter((s) => (!s.method || s.method === 'ncrp') && isSecondaryOnly(s.distribution))
                  .map((s) => `${s.name} (${p.data.distributions[s.distribution].name})`)
                  .join(', ')}
                , the primary beam is fully intercepted by the image receptor. Only secondary radiation (leakage and
                scatter) is included, per NCRP 147, and distances are measured from the patient/isocenter.
              </li>
            )}
            {anyPrimary && (
              <li>
                Preshielding from the image receptor is credited for primary barriers as noted: table/wall bucky{' '}
                {p.data.preshield.bucky.lead} mm Pb equivalent; cross-table cassette holder {p.data.preshield.crossTable.lead}{' '}
                mm Pb equivalent ({TABLE_REFS.preshield}).
              </li>
            )}
            {p.barriers.some((b) => b.existing.some((l) => l.mm > 0)) && (
              <li>
                Existing construction is credited as an equivalent thickness of the added material (the thickness with the same
                transmission), added to the required thickness. Concrete is credited at its stated density relative to
                standard-weight concrete (147 lb/ft³, 2.4 g/cm³); slabs on metal deck use the minimum thickness above the flutes (NCRP 147
                §2.3.5).
              </li>
            )}
            {usedDists.size > 0 && (
              <li>
                The NCRP 147 methodology is conservative. For x-ray sources it neglects attenuation by the patient (other than
                the image receptor and its support) and credits leakage and scatter conservatively.
              </li>
            )}
            <li>
              Recommended thicknesses are rounded up to standard commercial sizes (lead in nominal sheet thicknesses).
              {nonStdConcrete
                ? ' Concrete is calculated as standard-weight concrete and scaled to the density stated for each barrier or layer.'
                : ' Concrete values assume standard-weight concrete (147 lb/ft³, 2.35 g/cm³).'}
            </li>
            {userAssumptions.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ol>
        </section>

        <section>
          <h2>3. Drawings and measured distances</h2>
          {p.images.map((img) => {
            const ms = p.measurements.filter((m) => m.imageId === img.id);
            const autoRows = results.flatMap((r) =>
              r.contributions
                .filter((c) => c.auto && c.auto.imageId === img.id)
                .map((c) => ({ key: r.barrier.id + c.contribution.id, barrier: r.barrier.name, b: r.barrier, c })),
            );
            return (
              <figure key={img.id} className="rpt-figure">
                <svg viewBox={`0 0 ${img.width} ${img.height}`} width="100%">
                  <image href={img.src} x={0} y={0} width={img.width} height={img.height} />
                  <Overlay project={p} image={img} unit={unit} px={Math.max(img.width, img.height) / 900} />
                </svg>
                <figcaption>
                  <b>
                    {KIND_LABEL[img.kind]}: {img.name}
                  </b>
                  {img.scale ? ` — scaled from a ${dual(img.scale.lengthM)} reference dimension.` : ' — not scaled.'}
                </figcaption>
                {ms.length > 0 && (
                  <table className="rpt-table compact">
                    <thead>
                      <tr>
                        <th>Distance</th>
                        <th>Measured</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ms.map((m) => {
                        const L = measurementLengthM(m, p.images);
                        return (
                          <tr key={m.id}>
                            <td>
                              <span className="swatch" style={{ background: m.color }} /> {m.name}
                            </td>
                            <td>{L === null ? 'no scale' : dual(L)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
                {autoRows.length > 0 && (
                  <table className="rpt-table compact">
                    <thead>
                      <tr>
                        <th>Automatic distance</th>
                        <th>Drawn</th>
                        <th>Adjustment</th>
                        <th>Used in calculation</th>
                      </tr>
                    </thead>
                    <tbody>
                      {autoRows.map(({ key, barrier, b, c }) => (
                        <tr key={key}>
                          <td>
                            {c.source?.name} ({c.contribution.kind === 'primary' ? 'tube' : 'patient'}) → {barrier}
                          </td>
                          <td>
                            {c.baseDistanceM !== null ? dual(c.baseDistanceM) : '—'}
                            {storyText(b, c, unit) && <div className="small muted">{storyText(b, c, unit)}</div>}
                          </td>
                          <td>
                            {c.contribution.distance.offsetM
                              ? `${c.contribution.distance.offsetM > 0 ? '+' : '−'}${formatLength(Math.abs(c.contribution.distance.offsetM), unit)}`
                              : '—'}
                          </td>
                          <td>{c.distanceM ? dual(c.distanceM) : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </figure>
            );
          })}
          {p.images.length === 0 && <p className="muted">No drawings attached.</p>}
        </section>

        <section>
          <h2>4. Barrier calculations</h2>
          {results.map((r) => (
            <div key={r.barrier.id} className="rpt-barrier">
              <h3>{r.barrier.name}</h3>
              <p className="small">
                {r.barrier.location.charAt(0).toUpperCase() + r.barrier.location.slice(1)} · Adjacent:{' '}
                {r.barrier.adjacentArea || '—'} · {r.barrier.controlled ? 'Controlled' : 'Uncontrolled'} (P = {r.P}{' '}
                {du}/wk{r.shared ? `, this barrier's share of the ${r.shared.P} ${du}/wk goal at shared point “${r.shared.label}”` : ''}) · T = {fmtT(r.T)} · Solved for: {materialName(r.barrier.material)}
                <br />
                <i>{distanceGuidance(r.barrier.location, r.barrier.storyHeightM, unit)}</i>
              </p>
              <table className="rpt-table compact">
                <thead>
                  <tr>
                    <th>Contribution</th>
                    <th>Workload distribution</th>
                    <th>{anyPet || anyNm ? 'Basis' : 'K¹ (mGy/pt @1 m)'}</th>
                    <th>U</th>
                    <th>Distance</th>
                    <th>x_pre</th>
                    <th>Unshielded ({du}/wk)</th>
                    <th>Shielded ({du}/wk)</th>
                  </tr>
                </thead>
                <tbody>
                  {r.contributions.map((c) => {
                    const cc = c.contribution;
                    const m =
                      cc.distance.mode === 'measurement' ? p.measurements.find((x) => x.id === (cc.distance as { measurementId: string | null }).measurementId) : null;
                    return (
                      <tr key={cc.id}>
                        <td>
                          {cc.label}{r.zones && cc.kind === 'secondary' && cc.outsidePrimary ? ' †' : ''}
                          <div className="small muted">
                            {c.source?.method === 'pet'
                              ? '511 keV annihilation radiation'
                              : c.source?.method === 'nm'
                              ? `${p.data.nm.nuclides[c.source.nm?.nuclide ?? 'Tc99m']?.name ?? ''} photons`
                              : cc.kind === 'primary'
                              ? 'Primary'
                              : c.source?.method === 'dental'
                                ? 'Scatter + leakage'
                                : c.source?.method === 'ctDlp'
                                ? 'CT scatter'
                                : c.source?.method === 'cbct'
                                ? 'CBCT scatter'
                                : c.source?.method === 'dexa'
                                ? 'DXA scatter'
                                : c.source?.method === 'map'
                                  ? 'Scatter (vendor map)'
                                  : cc.scatter === 'side'
                                    ? 'Leakage + side scatter'
                                    : 'Leakage + fwd/backscatter'}
                            {c.source ? ` · source: ${c.source.name}` : ''}
                          </div>
                        </td>
                        <td>
                          {c.source?.method === 'dental'
                            ? `Dental, NCRP 145 (${c.source.dental?.unit === 'pano' ? 'panoramic' : 'intraoral'})`
                            : c.source?.method === 'ctDlp'
                            ? 'CT (DLP method)'
                            : c.source?.method === 'cbct'
                            ? 'CBCT (vendor scatter per scan)'
                            : c.source?.method === 'dexa'
                            ? 'Bone densitometry (NCRP 147 Sec. 5.7)'
                            : c.source?.method === 'pet'
                            ? 'PET patient (AAPM TG-108)'
                            : c.source?.method === 'nm'
                            ? 'Nuclear medicine (CNSC RIB / TG-108 model)'
                            : c.source?.method === 'map'
                              ? 'Manufacturer scatter map'
                              : p.data.distributions[cc.distribution].name}
                        </td>
                        <td>
                          {c.basis ? <span className="small">{c.basis}</span> : sci(c.K1)}
                        </td>
                        <td>{cc.kind === 'primary' ? c.U : c.source?.method === 'dental' ? `1 − U = ${+(1 - c.U).toFixed(3)}` : '—'}</td>
                        <td>
                          {c.distanceM ? formatLength(c.distanceM, unit) : '—'}
                          {c.distanceM ? <div className="small muted">{c.distanceM.toFixed(2)} m</div> : null}
                          <div className="small muted">
                            {cc.distance.mode === 'auto' && c.baseDistanceM !== null
                              ? `auto ${formatLength(c.baseDistanceM, unit)}`
                              : m
                                ? `“${m.name}”`
                                : cc.distance.mode === 'manual'
                                  ? 'entered'
                                  : ''}
                            {storyText(r.barrier, c, unit) ? ` (${storyText(r.barrier, c, unit)})` : ''}
                            {cc.distance.offsetM ? ` ${cc.distance.offsetM > 0 ? '+' : '−'} ${formatLength(Math.abs(cc.distance.offsetM), unit)}` : ''}
                          </div>
                        </td>
                        <td>
                          {cc.kind === 'primary' && cc.preshield !== 'none'
                            ? `${p.data.preshield[cc.preshield].lead} mm Pb eq.`
                            : '—'}
                        </td>
                        <td>{sci(c.unshieldedKerma)}</td>
                        <td>{sci(c.shieldedKerma)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {r.ok ? (
                <p>
                  Total unshielded {anyPet || anyNm ? 'D' : 'K'} = {sci(r.totalUnshielded)} {du}/wk; required overall transmission B = P/(T·{anyPet || anyNm ? 'D' : 'K'}) ={' '}
                  {r.requiredB! >= 1 ? '≥ 1' : sci(r.requiredB)}. Existing credited:{' '}
                  {r.barrier.existing
                    .filter((l) => l.mm > 0)
                    .map(
                      (l) =>
                        `${formatThicknessMm(l.mm, unit, 0)} ${materialName(l.material).toLowerCase()}` +
                        (l.material === 'concrete' && l.densityPcf && l.densityPcf !== STD_CONCRETE_PCF
                          ? ` at ${l.densityPcf} lb/ft³ (= ${formatThicknessMm(l.mm * concreteScale(l.densityPcf), unit, 0)} standard-weight)`
                          : ''),
                    )
                    .join('; ') || 'none'}.
                  {r.densityScale !== 1 && r.requiredMm! > 0 && (
                    <>
                      {' '}
                      Added concrete is {Math.round(r.densityScale * STD_CONCRETE_PCF)} lb/ft³: the standard-weight requirement of{' '}
                      {formatThicknessMm(r.requiredMm! * r.densityScale, unit)} is divided by {r.densityScale.toFixed(3)} (ρ / 147 lb/ft³).
                    </>
                  )}
                  {r.shared && (
                    <>
                      <br />
                      Shared occupied point “{r.shared.label}”: the doses through{' '}
                      {r.shared.members.map((m) => m.name).join(', ')} add at this point, so together they meet P = {r.shared.P} {du}/wk.
                      Shares: {r.shared.members.map((m) => `${m.name} ${sci(m.P)}`).join('; ')} {du}/wk, split so the total weight of
                      shielding is least (equal dose reduction per unit areal density). Combined T·D behind the required thicknesses ={' '}
                      {sci(r.shared.shielded)} {du}/wk.
                    </>
                  )}
                  {r.hour && (
                    <>
                      <br />
                      Worst hour ({hourBasis(r)}, no occupancy factor):{' '}
                      {+(r.hour.unshielded * 1000).toPrecision(3)} µSv unshielded, {+(r.hour.shielded * 1000).toPrecision(3)} µSv at the
                      required thickness{r.barrier.controlled ? '.' : ` (limit ${r.hour.limit * 1000} µSv in any one hour, ${HOURLY_LIMIT_CITE}).`}
                    </>
                  )}
                  {r.zones && (
                    <>
                      <br />
                      Evaluated as two zones (NCRP 147 §5.3.3): secondary radiation marked † only reaches the barrier outside the primary
                      beam (inside it the image receptor blocks it). Primary-beam area: {formatThicknessMm(r.zones.primaryMm, unit)}; rest of
                      the barrier (all secondary radiation): {formatThicknessMm(r.zones.secondaryMm, unit)}. The thicker governs.
                    </>
                  )}
                  <br />
                  Required added {materialName(r.barrier.material).toLowerCase()}:{' '}
                  <b>{r.requiredMm! > 0 ? formatThicknessMm(r.requiredMm!, unit) : 'none'}</b> → Recommended:{' '}
                  <b>{r.recommendation?.label}</b>
                </p>
              ) : (
                <div className="rpt-alert">Incomplete: {[...r.errors, ...r.contributions.flatMap((c) => c.errors)].join(' ')}</div>
              )}
              {r.barrier.notes && <p className="small">Note: {r.barrier.notes}</p>}
            </div>
          ))}
        </section>

        <section className="rpt-appendix">
          <h2>Appendix — calculation parameters used</h2>
          {usedDists.size > 0 && (<>
          <table className="rpt-table compact">
            <thead>
              <tr>
                <th>Workload distribution</th>
                <th>Kp¹</th>
                <th>Ksec¹ side</th>
                <th>Ksec¹ fwd/back</th>
              </tr>
            </thead>
            <tbody>
              {Object.values(p.data.distributions)
                .filter((d) => usedDists.has(d.id))
                .map((d) => (
                  <tr key={d.id}>
                    <td>{d.name}</td>
                    <td>{sci(d.kp1)}</td>
                    <td>{sci(d.ksecSide)}</td>
                    <td>{sci(d.ksecFwdBack)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
          <p className="small muted">K values in mGy per patient at 1 m ({TABLE_REFS.kp1}, {TABLE_REFS.ksec}).</p>
          <table className="rpt-table compact">
            <thead>
              <tr>
                <th>Workload distribution</th>
                <th>Beam</th>
                <th>Material</th>
                <th>α (mm⁻¹)</th>
                <th>β (mm⁻¹)</th>
                <th>γ</th>
              </tr>
            </thead>
            <tbody>
              {Object.values(p.data.distributions)
                .filter((d) => usedDists.has(d.id))
                .flatMap((d) =>
                  (['primaryFit', 'secondaryFit'] as const).flatMap((w) =>
                    MATERIALS.filter((m) => usedMats.has(m.id) && d[w][m.id]).map((m) => {
                      const f = d[w][m.id]!;
                      return (
                        <tr key={d.id + w + m.id}>
                          <td>{d.name}</td>
                          <td>{w === 'primaryFit' ? 'Primary' : 'Secondary'}</td>
                          <td>{m.name}</td>
                          <td>{f.alpha}</td>
                          <td>{f.beta}</td>
                          <td>{f.gamma}</td>
                        </tr>
                      );
                    }),
                  ),
                )}
            </tbody>
          </table>
          </>)}
          {usedSources.filter((x) => x.method === 'ctDlp' || x.method === 'map' || x.method === 'dental' || x.method === 'cbct' || x.method === 'dexa' || x.method === 'pet' || x.method === 'nm').length > 0 && (
            <table className="rpt-table compact">
              <thead>
                <tr>
                  <th>Source (CT / CBCT / DXA / PET / NM / scatter map / dental)</th>
                  <th>Transmission data</th>
                  <th>Material</th>
                  <th>α (mm⁻¹)</th>
                  <th>β (mm⁻¹)</th>
                  <th>γ</th>
                </tr>
              </thead>
              <tbody>
                {usedSources
                  .filter((x) => x.method === 'ctDlp' || x.method === 'map' || x.method === 'dental' || x.method === 'cbct' || x.method === 'dexa' || x.method === 'pet' || x.method === 'nm')
                  .flatMap((x) =>
                    MATERIALS.filter((m) => usedMats.has(m.id)).map((m) => {
                      const f = sourceFit(x, m.id, p.data);
                      return (
                        <tr key={x.id + m.id}>
                          <td>{x.name}</td>
                          <td>{sourceFitLabel(x, p.data)}</td>
                          <td>{m.name}</td>
                          {f && isTableFit(f) ? (
                            <td colSpan={3}>{f.points.map(([x, B]) => `B ${B} at ${x} mm`).join('; ')}</td>
                          ) : f && isTvlFit(f) ? (
                            <td colSpan={3}>
                              TVL₁ {+f.tvl1.toPrecision(4)} mm, TVL₂ {+f.tvl2.toPrecision(4)} mm
                            </td>
                          ) : (
                            <>
                              <td>{f?.alpha ?? '—'}</td>
                              <td>{f?.beta ?? '—'}</td>
                              <td>{f?.gamma ?? '—'}</td>
                            </>
                          )}
                        </tr>
                      );
                    }),
                  )}
              </tbody>
            </table>
          )}
          <p className="small muted">
            Archer equation: B(x) = [(1 + β/α)·e^(αγx) − β/α]^(−1/γ). Data tables{' '}
            {p.data.verification.verified
              ? `verified against NCRP 147 by ${p.data.verification.by || '—'} on ${p.data.verification.date || '—'}.`
              : 'NOT verified.'}
          </p>
          {builtInValueNotes(p.data, { distributions: usedDists, materials: usedMats, preshielding: anyPrimary }).map((n) => (
            <p key={n} className="small muted">
              {n}
            </p>
          ))}
          <p className="small muted">Distances are shown in {isImperial(unit) ? 'feet/inches with metric equivalents' : 'metric with feet/inch equivalents'}; all calculations were done in SI units.</p>
        </section>

        <section className="rpt-refs">
          <h2>References</h2>
          <ol className="small">
            <li>NCRP Report No. 147, Structural Shielding Design for Medical X-Ray Imaging Facilities. NCRP, Bethesda, MD, 2004.</li>
            <li>{PUBLIC_LIMITS_REFERENCE}</li>
            {anyDental && <li>NCRP Report No. 145, Radiation Protection in Dentistry. NCRP, Bethesda, MD, 2003 (revised 2004).</li>}
            {usedSources.some((s) => s.distribution === 'dbt') && (
              <>
                <li>
                  Yang K, Schultz TJ, Li X, Liu B. Radiation shielding calculation for digital breast tomosynthesis rooms with an
                  updated workload survey. J Radiol Prot 2017;37:230–246.
                </li>
                <li>
                  Yang K, Li X, Liu B. Scatter radiation intensities around a clinical digital breast tomosynthesis unit and the
                  impact on radiation shielding considerations. Med Phys 2016;43(3):1096–1110.
                </li>
              </>
            )}
            {anyCbct && (
              <>
                <li>
                  AAPM Task Group 261. Comprehensive quality control methodology and management of dental and maxillofacial cone beam
                  computed tomography (CBCT) systems. American Association of Physicists in Medicine, 2023.
                </li>
                <li>
                  Holroyd JR, Walker A. HPA-RPD-065: Recommendations for the design of X-ray facilities and the quality assurance of dental
                  cone beam CT systems. Health Protection Agency, Chilton, 2010.
                </li>
              </>
            )}
            {anyDexa && (
              <li>
                Hologic, Inc. QDR Bone Densitometry System Technical Specifications Manual, MAN-11124 Rev. 001, 2024 (Horizon scatter dose
                rates, Table 3), where the Hologic Horizon value is used.
              </li>
            )}
            {(anyPet || anyNm) && (
              <>
                <li>
                  Madsen MT, Anderson JA, Halama JR, Kleck J, Simpkin DJ, Votaw JR, Wendt RE, Williams LE, Yester MV. AAPM Task Group 108:
                  PET and PET/CT shielding requirements. Med Phys 2006;33(1):4–15.
                </li>
                {(anyPet || anyNm || p.barriers.some((b) => b.sharedPoint?.trim())) && <li>{WENDT_REF}</li>}
                {anyNm && (
                  <>
                    <li>Canadian Nuclear Safety Commission. Radionuclide Information Booklet. Ottawa, 2023 (Ga-67: 2016 edition).</li>
                    <li>Canadian Nuclear Safety Commission. REGDOC-2.5.6, Design of Rooms Where Unsealed Nuclear Substances Are Used. Ottawa.</li>
                    {p.data.nm.basis === 'mc' && (
                      <li>Oumano et al. J Appl Clin Med Phys 2025;26(5):e70084 (Monte Carlo broad-beam transmission fits, Table 2).</li>
                    )}
                  </>
                )}
              </>
            )}
            {usedSources.some((s) => s.method === 'map') && <li>Manufacturer scatter (isodose) data as shown in Section 3.</li>}
          </ol>
        </section>

        <section className="rpt-sign">
          <h2>Qualified Expert review</h2>
          <p>
            NCRP 147 requires that shielding designs be prepared or reviewed by a Qualified Expert. A radiation survey
            should be carried out after construction to confirm the shielding is adequate.
          </p>
          <div className="sig-grid">
            <div>
              <div className="sig-line" />
              {p.info.preparedBy || 'Qualified Expert'}
              {p.info.credentials ? `, ${p.info.credentials}` : ''}
            </div>
            <div>
              <div className="sig-line" />
              Date
            </div>
          </div>
          {(br.companyName || br.website) && (
            <div className="rpt-company-foot">
              {br.logo && <img src={br.logo} alt="" />}
              <div>
                <b>{br.companyName}</b>
                <div>{[br.address, br.phone, br.email, br.website].filter(Boolean).join(' · ')}</div>
                {br.footerNote && <div className="small">{br.footerNote}</div>}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function SourceBasis({ s, p }: { s: Source; p: import('../types').Project }) {
  if (s.method === 'dental' && s.dental) {
    const d = s.dental;
    return (
      <>
        dental {d.unit === 'pano' ? 'panoramic' : 'intraoral'} unit, NCRP 145: {d.kvp} kVp{' '}
        {d.waveform === '1ph' ? 'single-phase' : 'constant-potential / high-frequency'}, workload {d.workload ?? '—'} mA·min/week
        {d.unit !== 'pano' ? `, patient/receptor transmission a_pt = ${d.apt}` : ''}; leakage limit{' '}
        {d.leakage === 'us' ? 'U.S. 0.876 mGy/h (0.1 R/h)' : 'IEC 0.25 mGy/h'} at an effective {d.leakageMa} mA; scatter from{' '}
        {d.fieldCm2} cm² at {d.fieldDistM} m, {d.scatterAngle}°. Transmission: {sourceFitLabel(s, p.data)}.
      </>
    );
  }
  if (s.method === 'ctDlp') {
    const w = ctWeeklyAt1m(s.ct, p.data.ct);
    return (
      <>
        CT, NCRP 147 DLP method: {w.text}. Transmission: {sourceFitLabel(s, p.data)}.
      </>
    );
  }
  if (s.method === 'cbct') {
    const w = cbctWeeklyAt1m(s.cbct);
    return (
      <>
        cone-beam CT, vendor scatter at 1 m per scan ({(s.cbct?.protocols ?? []).map((r) => `${r.name}: ${r.scansPerWeek ?? '—'}/wk × ${r.uGyPerScan ?? '—'} µGy`).join('; ')}
        ): {w.text}. Transmission: {sourceFitLabel(s, p.data)}.
      </>
    );
  }
  if (s.method === 'dexa') {
    const q = s.dexa ?? defaultDexaParams();
    const w = dexaWeeklyAt1m(q);
    return (
      <>
        bone densitometry ({q.beam === 'pencil' ? 'pencil' : 'fan'} beam, {q.kvp} kVp maximum), NCRP 147 Sec. 5.7: {w.text}. Transmission:{' '}
        {sourceFitLabel(s, p.data)}.
      </>
    );
  }
  if (s.method === 'pet') {
    const q = s.pet ?? defaultPetParams();
    const w = petWeeklyAt1m(q, s.NOverride ?? p.patientsPerWeek, p.data.pet);
    return (
      <>
        PET patient location, AAPM TG-108: {p.data.pet.nuclides[q.nuclide].name}, {q.activityMBq ?? '—'} MBq per patient, arriving{' '}
        {+(q.delayH * 60).toFixed(1)} min after injection and staying {q.durationH ? +(q.durationH * 60).toFixed(1) : '—'} min
        {q.voided ? `, after voiding (× ${p.data.pet.voidFraction})` : ''}
        {q.gantryCredit ? `, scanner shielding credit ${Math.round(q.gantryCredit * 100)}%` : ', no scanner shielding credit'}
        {q.simultaneous > 1 ? `, up to ${q.simultaneous} patients at once` : ''}. Weekly dose: {w.errors.length ? w.errors.join(' ') : w.text}.
        Transmission: {sourceFitLabel(s, p.data)}.
      </>
    );
  }
  if (s.method === 'nm') {
    const q = s.nm ?? defaultNmParams();
    const w = nmWeeklyAt1m(q, s.NOverride ?? p.patientsPerWeek, p.data.nm);
    return (
      <>
        nuclear medicine location: {p.data.nm.nuclides[q.nuclide]?.name}, {q.activityMBq ?? '—'} MBq per patient, arriving{' '}
        {+(q.delayH * 60).toFixed(1)} min after administration and staying {q.durationH ? +(q.durationH * 60).toFixed(1) : '—'} min
        {q.voidFraction < 1 ? `, ${q.voidFraction} of the activity remaining after excretion` : ', no excretion credit'}
        {q.bodyTransmission < 1
          ? `, patient self-attenuation ${q.bodyTransmission}${q.bodyTransmission === WENDT_SELF_SHIELDING[q.nuclide] ? ' (whole-body estimate, Wendt, AAPM 2020)' : ''}`
          : ', no patient self-attenuation'}
        {q.voidFraction < 1 || q.bodyTransmission < 1 ? ' (credit taken; basis stated in the assumptions)' : ''}
        {q.decay ? '' : ', no decay during the stay'}
        {q.simultaneous > 1 ? `, up to ${q.simultaneous} patients at once` : ''}. Weekly dose: {w.errors.length ? w.errors.join(' ') : w.text}.
        Transmission: {sourceFitLabel(s, p.data)}.
      </>
    );
  }
  if (s.method === 'map') {
    return (
      <>
        manufacturer scatter map(s):{' '}
        {(s.maps ?? [])
          .map((m) => {
            const img = p.images.find((i) => i.id === m.imageId);
            return img ? `“${img.name}” (${img.scatter?.view}, ${img.scatter?.valueUnit} ${img.scatter?.perUnit}) × ${m.perWeek ?? '—'}/week` : 'missing map';
          })
          .join('; ')}
        . Transmission: {sourceFitLabel(s, p.data)}.
      </>
    );
  }
  return (
    <>
      {p.data.distributions[s.distribution].name}, N = {s.NOverride ?? p.patientsPerWeek ?? '—'} patients/week
      {s.NOverride != null ? ' (source-specific)' : ''}
    </>
  );
}

/** What the worst-hour figure includes, for the report line. */
function hourBasis(r: BarrierResult): string {
  const h = r.hour!;
  const nuclearText = `${r.contributions.some((c) => c.source?.method === 'pet') ? 'PET' : 'nuclear medicine'} patient locations at their worst hour at once`;
  const xrayText = `x-ray at ${h.xrayPercent}% of the weekly workload`;
  return h.nuclear && h.xray ? `${nuclearText}, plus ${xrayText}` : h.nuclear ? `all ${nuclearText}` : xrayText;
}

function usedSourcesHas(p: import('../types').Project, pred: (s: Source) => boolean): boolean {
  return p.sources.some((s) => pred(s) && p.barriers.some((b) => b.contributions.some((c) => c.sourceId === s.id)));
}

/** Story-height breakdown of a floor/ceiling distance, e.g. "h 1.00 m + H 4.30 m", or '' when not used. */
function storyText(b: Barrier, c: ContributionResult, unit: Project['displayUnit']): string {
  const H = storyHeight(b);
  if (H === null || c.sourceHeightM == null) return '';
  const h = formatLength(c.sourceHeightM, unit);
  return b.location === 'floor' ? `h ${h} + H ${formatLength(H, unit)}` : `H ${formatLength(H, unit)} − h ${h}`;
}
