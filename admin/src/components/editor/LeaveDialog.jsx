import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

export function LeaveDialog({ open, count, busy, onStay, onDiscard, onSaveAndLeave }) {
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onStay(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>You have changes that are not saved</DialogTitle>
          <DialogDescription>
            {count === 1 ? '1 section has' : `${count} sections have`} changes that are not saved yet. If you leave now, they will be lost.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onStay}>Keep editing</Button>
          <Button type="button" variant="outline" className="text-rose-700" onClick={onDiscard} disabled={busy}>Leave without saving</Button>
          <Button type="button" onClick={onSaveAndLeave} disabled={busy}>{busy ? 'Saving...' : 'Save and leave'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
