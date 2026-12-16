import { ArrowDown, ArrowUp, Copy, Eye, EyeOff, PanelLeftClose, Plus, Search, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

function RowButton({ label, onClick, disabled, danger, children }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40',
        danger && 'text-rose-600 hover:bg-rose-50 hover:text-rose-700'
      )}
    >
      {children}
    </button>
  );
}

/** The list of sections on the page. Every row can be chosen with the keyboard. */
export function SectionList({
  blocks,
  selectedId,
  dirtyIds,
  search,
  onSearch,
  canEdit,
  canAdd,
  onSelect,
  onMove,
  onDuplicate,
  onToggleHide,
  onRemove,
  onAdd,
  onCollapse
}) {
  const q = search.trim().toLowerCase();
  const rows = blocks
    .map((block, index) => ({ block, index }))
    .filter(
      ({ block }) =>
        !q || (block.name || '').toLowerCase().includes(q) || (block.type || '').toLowerCase().includes(q)
    );

  return (
    <div className="flex h-full min-h-0 flex-col bg-card">
      <div className="flex items-center justify-between gap-2 border-b bg-muted/40 px-4 py-3">
        <h2 className="text-xs font-bold uppercase tracking-wider text-foreground">Page sections</h2>
        <div className="flex items-center gap-1.5">
          {canAdd && (
            <Button type="button" size="sm" className="h-8 px-2.5 text-xs" onClick={onAdd}>
              <Plus className="h-3.5 w-3.5" /> Add
            </Button>
          )}
          {onCollapse && (
            <button
              type="button"
              onClick={onCollapse}
              aria-label="Hide the sections list"
              title="Hide the sections list"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
      <div className="border-b px-3 py-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            type="search"
            aria-label="Find a section"
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            placeholder="Find a section..."
            className="h-9 pl-8 text-xs"
          />
        </div>
      </div>
      <ul className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2.5" aria-label="Sections on this page">
        {rows.length === 0 && (
          <li className="px-2 py-6 text-center text-sm text-muted-foreground">
            {blocks.length === 0 ? 'This page has no sections yet.' : 'No section matches your search.'}
          </li>
        )}
        {rows.map(({ block, index }) => {
          const selected = block._id === selectedId;
          const unsaved = dirtyIds.includes(block._id);
          return (
            <li
              key={block._id}
              className={cn(
                'rounded-xl border text-sm transition-colors',
                selected ? 'border-primary bg-primary/5 shadow-sm' : 'border-border bg-card hover:bg-muted/50',
                block.hidden && 'opacity-60'
              )}
            >
              <button
                type="button"
                onClick={() => onSelect(block._id)}
                aria-current={selected ? 'true' : undefined}
                className="flex w-full items-center justify-between gap-2 rounded-t-xl px-3 pb-1 pt-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="truncate font-medium">{block.name}</span>
                <span className="flex shrink-0 items-center gap-1">
                  {unsaved && <Badge variant="warning" className="px-1.5 py-0 text-[10px]">Unsaved</Badge>}
                  {block.hidden && <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">Hidden</Badge>}
                  {block.isGlobal && <Badge variant="outline" className="px-1.5 py-0 text-[10px]">Shared</Badge>}
                </span>
              </button>
              {canEdit && (
                <div className="flex items-center gap-0.5 px-1.5 pb-1.5">
                  <RowButton label={`Move "${block.name}" up`} disabled={index === 0} onClick={() => onMove(index, -1)}>
                    <ArrowUp className="h-3.5 w-3.5" />
                  </RowButton>
                  <RowButton label={`Move "${block.name}" down`} disabled={index === blocks.length - 1} onClick={() => onMove(index, 1)}>
                    <ArrowDown className="h-3.5 w-3.5" />
                  </RowButton>
                  <RowButton label={`Duplicate "${block.name}"`} onClick={() => onDuplicate(block, index)}>
                    <Copy className="h-3.5 w-3.5" />
                  </RowButton>
                  <RowButton label={`${block.hidden ? 'Show' : 'Hide'} "${block.name}" on the website`} onClick={() => onToggleHide(block)}>
                    {block.hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </RowButton>
                  <span className="ml-auto">
                    <RowButton label={`Remove "${block.name}" from this page`} danger onClick={() => onRemove(block)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </RowButton>
                  </span>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
