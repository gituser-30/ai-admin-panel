import { useId } from 'react';
import { cn } from '@/lib/utils';

/** A file chooser that works with the keyboard: the real input stays focusable (hidden visually only). */
export function FilePickButton({ children, accept, onFile, disabled, className }) {
  const id = useId();
  return (
    <label
      htmlFor={id}
      className={cn(
        'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-input bg-card px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-accent focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-1',
        disabled && 'pointer-events-none opacity-50',
        className
      )}
    >
      {children}
      <input
        id={id}
        type="file"
        accept={accept}
        disabled={disabled}
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onFile(file);
        }}
      />
    </label>
  );
}
