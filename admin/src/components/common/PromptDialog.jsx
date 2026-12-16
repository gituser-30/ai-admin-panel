import { useEffect, useId, useState } from 'react';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

// Asks for a line of text. onSubmit(value) on OK, onCancel() on Cancel/Escape/close.
// Cancel must never be treated as an empty answer: usePrompt() resolves null.
export function PromptDialog({
  open, title, description, label = 'Note', placeholder, initialValue = '',
  multiline = true, required = false, submitLabel = 'Save', cancelLabel = 'Cancel',
  destructive = false, onSubmit, onCancel
}) {
  const [value, setValue] = useState(initialValue);
  const id = useId();

  useEffect(() => {
    if (open) setValue(initialValue);
  }, [open, initialValue]);

  const Field = multiline ? Textarea : Input;
  const canSubmit = !required || value.trim().length > 0;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onCancel?.(); }}>
      <DialogContent>
        <form
          onSubmit={(e) => { e.preventDefault(); if (canSubmit) onSubmit?.(value); }}
          className="grid gap-4"
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            {description && <DialogDescription>{description}</DialogDescription>}
          </DialogHeader>
          <div className="grid gap-1.5">
            <Label htmlFor={id}>{label}</Label>
            <Field id={id} value={value} onChange={(e) => setValue(e.target.value)} placeholder={placeholder} autoFocus />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancel}>{cancelLabel}</Button>
            <Button type="submit" variant={destructive ? 'destructive' : 'default'} disabled={!canSubmit}>
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
