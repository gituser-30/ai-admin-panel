import { useEffect, useState } from 'react';
import { api } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { describeError } from './editorUtils';

export function PageSettingsDialog({ open, onOpenChange, page, onSaved }) {
  const [title, setTitle] = useState('');
  const [path, setPath] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setTitle(page?.title || '');
      setPath(page?.path || '');
      setError('');
    }
  }, [open, page?.title, page?.path]);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { data } = await api.patch(`/pages/${page._id}`, { title: title.trim(), path: path.trim() });
      onSaved(data.page);
      onOpenChange(false);
    } catch (err) {
      setError(describeError(err, 'Could not update the page.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Page title and web address</DialogTitle>
            <DialogDescription>The web address is the last part of the link people type to reach this page.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="page-title">Page title</Label>
            <Input id="page-title" required value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="page-path">Web address</Label>
            <Input id="page-path" required value={path} onChange={(e) => setPath(e.target.value)} />
          </div>
          {error && <p role="alert" className="rounded-lg bg-rose-50 p-2.5 text-sm text-rose-800">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? 'Saving...' : 'Save changes'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
