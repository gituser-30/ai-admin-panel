import { useState } from 'react';
import { Search } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

function Choice({ title, description, onClick, disabled }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="rounded-xl border bg-card p-4 text-left transition-colors hover:border-primary hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
    >
      <div className="text-sm font-semibold">{title}</div>
      {description && <div className="mt-1 text-xs text-muted-foreground">{description}</div>}
    </button>
  );
}

export function AddSectionDialog({ open, onOpenChange, templates, library, busy, onPickTemplate, onPickLibrary }) {
  const [tab, setTab] = useState('templates');
  const [search, setSearch] = useState('');
  const q = search.trim().toLowerCase();

  const tplList = templates.filter(
    (t) => !q || (t.name || '').toLowerCase().includes(q) || (t.description || '').toLowerCase().includes(q)
  );
  const libList = library.filter(
    (l) => !q || (l.name || '').toLowerCase().includes(q) || (l.type || '').toLowerCase().includes(q)
  );

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) setSearch(''); }}>
      <DialogContent className="flex max-h-[85vh] max-w-2xl flex-col">
        <DialogHeader>
          <DialogTitle>Add a section to this page</DialogTitle>
          <DialogDescription>
            The new section is placed below the one you have selected.
          </DialogDescription>
        </DialogHeader>
        <div role="tablist" aria-label="Where to take the section from" className="flex gap-2 border-b pb-2">
          {[
            { id: 'templates', label: 'Ready-made sections' },
            { id: 'library', label: `Copy an existing section (${library.length})` }
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                'rounded-lg px-3 py-1.5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                tab === t.id ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:text-foreground'
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            type="search"
            aria-label="Search sections"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search (for example table, gallery, form, notice)..."
            className="pl-9 text-sm"
          />
        </div>
        <div className="grid min-h-0 grid-cols-1 gap-3 overflow-y-auto sm:grid-cols-2" role="tabpanel">
          {tab === 'templates' &&
            tplList.map((t) => (
              <Choice key={t.key} title={t.name} description={t.description} disabled={busy} onClick={() => onPickTemplate(t.key)} />
            ))}
          {tab === 'library' &&
            libList.map((l) => (
              <Choice key={l._id} title={l.name} description={l.type} disabled={busy} onClick={() => onPickLibrary(l._id)} />
            ))}
          {((tab === 'templates' && tplList.length === 0) || (tab === 'library' && libList.length === 0)) && (
            <p className="col-span-full py-8 text-center text-sm text-muted-foreground">Nothing found. Try a different word.</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
