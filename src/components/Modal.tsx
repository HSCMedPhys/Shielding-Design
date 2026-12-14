import { useEffect, useRef, useState } from 'react';

export interface PromptRequest {
  title: string;
  message?: string;
  placeholder?: string;
  initial?: string;
  validate?: (v: string) => string | null;
  resolve: (v: string | null) => void;
}

export function PromptModal({ req, onClose }: { req: PromptRequest; onClose: () => void }) {
  const [v, setV] = useState(req.initial ?? '');
  const [err, setErr] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const submit = () => {
    const e = req.validate?.(v) ?? null;
    if (e) return setErr(e);
    req.resolve(v);
    onClose();
  };
  const cancel = () => {
    req.resolve(null);
    onClose();
  };
  return (
    <div className="modal-backdrop" onPointerDown={cancel}>
      <div className="modal" onPointerDown={(e) => e.stopPropagation()}>
        <h3>{req.title}</h3>
        {req.message && <p className="muted">{req.message}</p>}
        <input
          ref={ref}
          value={v}
          placeholder={req.placeholder}
          onChange={(e) => {
            setV(e.target.value);
            setErr(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') submit();
            if (e.key === 'Escape') cancel();
          }}
        />
        {err && <div className="error">{err}</div>}
        <div className="modal-actions">
          <button onClick={cancel}>Cancel</button>
          <button className="primary" onClick={submit}>
            OK
          </button>
        </div>
      </div>
    </div>
  );
}
