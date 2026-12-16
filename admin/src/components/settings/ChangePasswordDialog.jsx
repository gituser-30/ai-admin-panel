import { useState } from 'react';
import { api } from '@/api/client';
import { getErrorMessage } from '@/lib/api';
import { addToast } from '@/components/ui/Toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field } from './Field';

// Lets a signed-in person choose their own password (needed after an admin sets a temporary one).
export function ChangePasswordDialog({ open, onOpenChange, onDone }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setCurrent('');
    setNext('');
    setAgain('');
    setError('');
  };

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (next.length < 8) return setError('The new password needs at least 8 characters.');
    if (next !== again) return setError('The two new passwords are not the same.');
    setBusy(true);
    try {
      await api.post('/auth/change-password', { currentPassword: current, password: next });
      addToast('Your password was changed.', 'success');
      reset();
      onOpenChange(false);
      onDone?.();
    } catch (err) {
      setError(getErrorMessage(err, 'Could not change the password. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) reset();
        onOpenChange(v);
      }}
    >
      <DialogContent>
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Change my password</DialogTitle>
            <DialogDescription>Type the password you use now, then choose a new one.</DialogDescription>
          </DialogHeader>
          <Field id="cp-current" label="Password I use now" required>
            <Input id="cp-current" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
          </Field>
          <Field id="cp-new" label="New password" help="At least 8 characters." required>
            <Input id="cp-new" type="password" autoComplete="new-password" minLength={8} required value={next} onChange={(e) => setNext(e.target.value)} />
          </Field>
          <Field id="cp-again" label="New password again" required>
            <Input id="cp-again" type="password" autoComplete="new-password" required value={again} onChange={(e) => setAgain(e.target.value)} />
          </Field>
          {error && (
            <p role="alert" className="text-sm font-medium text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Saving...' : 'Change password'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
