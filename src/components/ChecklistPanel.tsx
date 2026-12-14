import { useMemo, useState } from 'react';
import { computeBarrier } from '../calc';
import { checklistGo, evaluateChecklist, isComplete, type CheckState, type EvaluatedItem, type GoTarget } from '../checklist';
import type { Project } from '../types';

interface Props {
  project: Project;
  update: (fn: (p: Project) => Project) => void;
  onGo: (t: GoTarget) => void;
}

const ICON: Record<EvaluatedItem['outcome'], { icon: string; cls: string; label: string }> = {
  done: { icon: '✔', cls: 'ok', label: 'Done' },
  accepted: { icon: '✔', cls: 'acc', label: 'Accepted' },
  na: { icon: '–', cls: 'na', label: 'N/A' },
  open: { icon: '○', cls: 'open', label: 'To confirm' },
  warn: { icon: '!', cls: 'warn', label: 'Check' },
  fail: { icon: '✖', cls: 'fail', label: 'Needs action' },
};

export default function ChecklistPanel({ project, update, onGo }: Props) {
  const [outstandingOnly, setOutstandingOnly] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const results = useMemo(() => project.barriers.map((b) => computeBarrier(b, project)), [project]);
  const items = useMemo(() => evaluateChecklist(project, results), [project, results]);

  const done = items.filter((i) => isComplete(i.outcome)).length;
  const pct = items.length ? Math.round((done / items.length) * 100) : 0;
  const sections = [...new Set(items.map((i) => i.item.section))];

  const setState = (id: string, patch: Partial<CheckState>) =>
    update((p) => {
      const cur = p.checklist[id] ?? { checked: false, na: false, note: '' };
      return { ...p, checklist: { ...p.checklist, [id]: { ...cur, ...patch } } };
    });

  return (
    <div className="panel checklist">
      <div className="card">
        <div className="cl-progress-head">
          <b>Design checklist</b>
          <span>
            {done} / {items.length} complete
          </span>
        </div>
        <div className="cl-bar">
          <div style={{ width: `${pct}%` }} />
        </div>
        <p className="small muted">
          Work through these in order. <b>Automatic</b> items update as you work. <b>To confirm</b> items are your
          professional judgment, so tick them once checked. Mark items <b>N/A</b> or <b>Accept</b> them with a note when
          they don’t apply. The checklist is printed in the report appendix.
        </p>
        <label className="check small">
          <input type="checkbox" checked={outstandingOnly} onChange={(e) => setOutstandingOnly(e.target.checked)} /> Show
          outstanding items only
        </label>
      </div>

      {sections.map((sec) => {
        const secItems = items.filter((i) => i.item.section === sec);
        const secDone = secItems.filter((i) => isComplete(i.outcome)).length;
        const shown = outstandingOnly ? secItems.filter((i) => !isComplete(i.outcome)) : secItems;
        if (!shown.length && outstandingOnly) return null;
        return (
          <div key={sec} className="cl-section">
            <div className="cl-section-title">
              <span>{sec}</span>
              <span className={secDone === secItems.length ? 'cl-count ok' : 'cl-count'}>
                {secDone}/{secItems.length}
              </span>
            </div>
            {shown.map((ev) => {
              const { item, auto, state, outcome } = ev;
              const ic = ICON[outcome];
              const isOpen = expanded === item.id;
              const go = checklistGo(item, project, results);
              const manual = !item.auto;
              return (
                <div key={item.id} className={`cl-item ${ic.cls}`}>
                  <div className="cl-row">
                    {manual && outcome !== 'na' ? (
                      <input
                        type="checkbox"
                        className="cl-check"
                        checked={state.checked}
                        onChange={(e) => setState(item.id, { checked: e.target.checked })}
                        title="Mark as confirmed"
                      />
                    ) : (
                      <span className={`cl-icon ${ic.cls}`} title={ic.label}>
                        {ic.icon}
                      </span>
                    )}
                    <div className="cl-main" onClick={() => setExpanded(isOpen ? null : item.id)}>
                      <div className="cl-title">
                        {item.title}
                        {!manual && <span className="cl-tag">auto</span>}
                      </div>
                      {auto?.detail && <div className={`small cl-detail ${auto.status}`}>{auto.detail}</div>}
                      {state.note && !isOpen && <div className="small muted">Note: {state.note}</div>}
                    </div>
                    {go && (
                      <button className="link" onClick={() => onGo(go)} title="Go to where this is set">
                        Go →
                      </button>
                    )}
                  </div>
                  {isOpen && (
                    <div className="cl-body">
                      <p className="small">{item.help}</p>
                      <div className="cl-actions">
                        {outcome === 'warn' || outcome === 'accepted' ? (
                          <label className="check small">
                            <input type="checkbox" checked={state.checked} onChange={(e) => setState(item.id, { checked: e.target.checked })} />
                            Accept as-is (explain in note)
                          </label>
                        ) : null}
                        {item.allowNA && (
                          <label className="check small">
                            <input type="checkbox" checked={state.na} onChange={(e) => setState(item.id, { na: e.target.checked })} />
                            Not applicable
                          </label>
                        )}
                      </div>
                      <input
                        className="small"
                        placeholder={state.na || outcome === 'accepted' ? 'Reason (shown in report)…' : 'Note (optional, shown in report)…'}
                        value={state.note}
                        onChange={(e) => setState(item.id, { note: e.target.value })}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
