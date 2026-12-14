import { useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { TIPS, type TipId } from '../tips';

/**
 * Small "i" button that explains an input: what it is and why the calculation needs it.
 * Opens on mouse hover, on keyboard focus, and on tap/click (tap again, tap elsewhere or press Esc to close).
 * The bubble is drawn in a portal with fixed positioning so scrolling panels never clip it.
 * Used only in the editing panels, never in the report.
 */
export function InfoTip({ id, text }: { id?: TipId; text?: string }) {
  const body = text ?? (id ? TIPS[id] : '');
  const tipId = useId();
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const show = hover || focus || pinned;

  useLayoutEffect(() => {
    if (!show) return setPos(null);
    const place = () => {
      const b = btn.current?.getBoundingClientRect();
      const p = pop.current;
      if (!b || !p) return;
      const w = p.offsetWidth;
      const h = p.offsetHeight;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const left = Math.max(8, Math.min(b.left + b.width / 2 - w / 2, vw - w - 8));
      const below = b.bottom + 6;
      const top = below + h > vh - 8 && b.top - h - 6 > 8 ? b.top - h - 6 : below;
      setPos({ top, left });
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [show]);

  useEffect(() => {
    if (!show) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPinned(false);
        setHover(false);
        setFocus(false);
      }
    };
    const onDown = (e: globalThis.PointerEvent) => {
      const t = e.target as Node;
      if (!btn.current?.contains(t) && !pop.current?.contains(t)) {
        setPinned(false);
        setHover(false);
      }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [show]);

  if (!body) return null;
  const onClick = (e: MouseEvent) => {
    // inside a <label>: don't let the click reach the label's control
    e.preventDefault();
    e.stopPropagation();
    setPinned((v) => !v);
  };
  const isMouse = (e: PointerEvent) => e.pointerType === 'mouse';
  return (
    <>
      <button
        ref={btn}
        type="button"
        className="infotip"
        aria-label="More information"
        aria-describedby={show ? tipId : undefined}
        aria-expanded={show}
        onClick={onClick}
        onPointerEnter={(e) => isMouse(e) && setHover(true)}
        onPointerLeave={(e) => isMouse(e) && setHover(false)}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
      >
        <span aria-hidden="true">i</span>
      </button>
      {show &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={pop}
            id={tipId}
            role="tooltip"
            className="infotip-pop"
            style={pos ? { top: pos.top, left: pos.left } : { top: -9999, left: -9999 }}
            onPointerEnter={(e) => isMouse(e) && setHover(true)}
            onPointerLeave={(e) => isMouse(e) && setHover(false)}
          >
            {body}
          </div>,
          document.body,
        )}
    </>
  );
}
