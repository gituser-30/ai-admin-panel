import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

/**
 * Colour picker that waits until the person stops dragging before it reports the colour,
 * so one drag causes one save instead of dozens.
 */
export function DebouncedColorInput({ value, onCommit, delay = 600, fallback = '#ffffff', className, ...rest }) {
  const [local, setLocal] = useState(value || fallback);
  const timer = useRef(null);
  const pending = useRef(null);
  const commitRef = useRef(onCommit);
  commitRef.current = onCommit;

  // Follow the saved value when it changes from outside (a different element or a reset).
  useEffect(() => {
    if (pending.current === null) setLocal(value || fallback);
  }, [value, fallback]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const flush = () => {
    clearTimeout(timer.current);
    if (pending.current !== null) {
      const v = pending.current;
      pending.current = null;
      commitRef.current?.(v);
    }
  };

  return (
    <input
      type="color"
      value={local}
      onChange={(e) => {
        const v = e.target.value;
        setLocal(v);
        pending.current = v;
        clearTimeout(timer.current);
        timer.current = setTimeout(flush, delay);
      }}
      onBlur={flush}
      className={cn('h-8 w-9 cursor-pointer rounded border border-input bg-card p-0.5', className)}
      {...rest}
    />
  );
}
