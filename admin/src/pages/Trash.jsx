import { useState } from 'react';
import { RotateCcw, Trash2, FileText, Search } from 'lucide-react';
import { api } from '@/api/client';
import { useAuthStore, useSiteStore } from '@/store/authStore';
import { hasPermission } from '@/utils/permissions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { LoadingState } from '@/components/common/LoadingState';
import { useConfirm } from '@/components/common/confirm';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { NoSite } from '@/components/content/NoSite';
import { Pager } from '@/components/content/Pager';
import { useLoad } from '@/components/content/useLoad';
import { useRun } from '@/components/content/useRun';
import { formatDate } from '@/components/content/helpers';

const PAGE_SIZE = 25;

export function Trash() {
  useDocumentTitle('Trash');
  const { user } = useAuthStore();
  const { currentSite } = useSiteStore();
  const confirm = useConfirm();
  const { run, isBusy, anyBusy } = useRun();
  const canRestore = hasPermission(user, 'pages:restore');
  const canDelete = hasPermission(user, 'pages:delete');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  const { data, loading, error, reload } = useLoad(
    async () => (await api.get(`/sites/${currentSite._id}/trash`)).data.pages || [],
    [currentSite?._id],
    { enabled: Boolean(currentSite) }
  );

  if (!currentSite) return <NoSite />;

  const all = data || [];
  const q = query.trim().toLowerCase();
  const filtered = q ? all.filter((p) => `${p.title} ${p.path}`.toLowerCase().includes(q)) : all;
  const lastPage = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, lastPage);
  const rows = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  const restore = async (p) => {
    const { ok } = await run(`restore:${p._id}`, () => api.post(`/pages/${p._id}/restore`), {
      success: `"${p.title}" is back in Pages as a draft.`,
      error: 'Could not restore this page.'
    });
    if (ok) reload();
  };

  const permanentDelete = async (p) => {
    const ok = await confirm({
      title: 'Delete this page for good?',
      description: `"${p.title}" will be deleted permanently and cannot be brought back.`,
      confirmLabel: 'Delete permanently',
      destructive: true
    });
    if (!ok) return;
    const res = await run(`delete:${p._id}`, () => api.delete(`/pages/${p._id}/permanent`), {
      success: 'Page deleted permanently.',
      successType: 'info',
      error: 'Could not delete this page.'
    });
    if (res.ok) reload();
  };

  const actions = (p) => (
    <div className="flex flex-wrap items-center gap-2">
      {canRestore && (
        <Button size="sm" disabled={anyBusy} onClick={() => restore(p)}>
          <RotateCcw /> {isBusy(`restore:${p._id}`) ? 'Restoring...' : 'Restore'}
          <span className="sr-only"> {p.title}</span>
        </Button>
      )}
      {canDelete && (
        <Button size="sm" variant="outline" className="text-destructive" disabled={anyBusy} onClick={() => permanentDelete(p)}>
          <Trash2 /> {isBusy(`delete:${p._id}`) ? 'Deleting...' : 'Delete for good'}
          <span className="sr-only"> {p.title}</span>
        </Button>
      )}
    </div>
  );

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title="Trash"
        description="Deleted pages wait here. Restored pages come back as drafts."
      />

      {loading && !data ? (
        <LoadingState label="Loading deleted pages" rows={3} />
      ) : error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : all.length === 0 ? (
        <EmptyState icon={Trash2} title="Trash is empty" description="Pages you delete will appear here so you can bring them back." />
      ) : (
        <>
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              type="search"
              aria-label="Search deleted pages"
              className="pl-9"
              placeholder="Search deleted pages"
              value={query}
              onChange={(e) => { setQuery(e.target.value); setPage(1); }}
            />
          </div>

          {filtered.length === 0 ? (
            <EmptyState title="No deleted page matches your search" action={<Button variant="outline" onClick={() => setQuery('')}>Clear search</Button>} />
          ) : (
            <div className="overflow-hidden rounded-2xl border bg-card" aria-busy={loading}>
              {/* Phones: one card per page */}
              <ul className="divide-y md:hidden">
                {rows.map((p) => (
                  <li key={p._id} className="space-y-3 p-4">
                    <div>
                      <div className="font-semibold text-foreground break-words">{p.title}</div>
                      <div className="text-xs text-muted-foreground break-all">{p.path}</div>
                      <div className="mt-1 text-xs text-muted-foreground">Deleted {formatDate(p.deletedAt)}</div>
                    </div>
                    {actions(p)}
                  </li>
                ))}
              </ul>
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Page</TableHead>
                      <TableHead>Web address</TableHead>
                      <TableHead>Deleted on</TableHead>
                      <TableHead className="text-right">What to do</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((p) => (
                      <TableRow key={p._id}>
                        <TableCell className="font-medium">
                          <span className="flex items-center gap-2"><FileText className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />{p.title}</span>
                        </TableCell>
                        <TableCell className="text-muted-foreground break-all">{p.path}</TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">{formatDate(p.deletedAt)}</TableCell>
                        <TableCell className="text-right"><div className="flex justify-end">{actions(p)}</div></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <Pager page={current} total={filtered.length} pageSize={PAGE_SIZE} onPage={setPage} noun="deleted pages" />
            </div>
          )}
        </>
      )}
    </div>
  );
}
