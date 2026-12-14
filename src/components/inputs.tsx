import { useEffect, useState } from 'react';
import { formatLength, parseLength, type LengthUnit } from '../units';

/** Text input for a length; shows the value in the display unit, accepts any unit typed. */
export function LengthInput({
  valueM,
  unit,
  onChange,
  placeholder,
  allowZero,
}: {
  valueM: number | null;
  unit: LengthUnit;
  onChange: (m: number | null) => void;
  placeholder?: string;
  allowZero?: boolean;
}) {
  const fmt = (v: number | null) => (v === null ? '' : v === 0 ? '0' : formatLength(v, unit));
  const [text, setText] = useState(fmt(valueM));
  const [bad, setBad] = useState(false);
  useEffect(() => {
    setText(fmt(valueM));
    setBad(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valueM, unit]);
  const commit = () => {
    if (!text.trim()) {
      onChange(null);
      return;
    }
    const v = parseLength(text, unit);
    if (v === null || v < 0 || (!allowZero && v === 0)) {
      setBad(true);
      return;
    }
    onChange(v);
    setText(fmt(v));
  };
  return (
    <input
      className={bad ? 'bad' : ''}
      value={text}
      placeholder={placeholder ?? (unit === 'ft-in' ? `e.g. 12' 6"` : 'e.g. 3.8 m')}
      title={`Type any unit: 12' 6", 150 in, 3.8 m, 380 cm…`}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  );
}

/** Numeric input that commits on blur, allowing temporarily-invalid text while typing. */
export function NumberInput({
  value,
  onChange,
  step,
  min,
  max,
  placeholder,
  className,
}: {
  value: number | null | undefined;
  onChange: (v: number | null) => void;
  step?: number;
  min?: number;
  max?: number;
  placeholder?: string;
  className?: string;
}) {
  const [text, setText] = useState(value == null ? '' : String(value));
  useEffect(() => setText(value == null ? '' : String(value)), [value]);
  return (
    <input
      className={className}
      type="number"
      step={step ?? 'any'}
      min={min}
      max={max}
      value={text}
      placeholder={placeholder}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        if (text.trim() === '') return onChange(null);
        const v = parseFloat(text);
        if (isFinite(v)) onChange(v);
        else setText(value == null ? '' : String(value));
      }}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  );
}

export function fmtT(T: number): string {
  const inv = 1 / T;
  if (Math.abs(inv - Math.round(inv)) < 1e-6 && Math.round(inv) !== 1) return `1/${Math.round(inv)}`;
  return String(+T.toFixed(4));
}

export function sci(v: number | null | undefined, digits = 3): string {
  if (v == null || !isFinite(v)) return '—';
  if (v === 0) return '0';
  const a = Math.abs(v);
  if (a >= 0.01 && a < 1000) return String(+v.toPrecision(digits));
  return v.toExponential(digits - 1).replace('e', '×10^').replace('^+', '^');
}
