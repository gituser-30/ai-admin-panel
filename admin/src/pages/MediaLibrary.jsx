import { useRef, useState } from 'react';
import { Upload, Search, Trash2, RefreshCw, FileText, Image as ImageIcon } from 'lucide-react';
import { api } from '@/api/client';
import { useAuthStore, useSiteStore } from '@/store/authStore';
import { hasPermission } from '@/utils/permissions';
import { addToast } from '@/components/ui/Toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { LoadingState } from '@/components/common/LoadingState';
import { useConfirm } from '@/components/common/confirm';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { NoSite } from '@/components/content/NoSite';
import { useLoad } from '@/components/content/useLoad';
import { useRun } from '@/components/content/useRun';
import { errorText, useDebounced } from '@/components/content/helpers';

const SHOW = 48;

export function MediaLibrary() {
  useDocumentTitle('Pictures and files');
  const { user } = useAuthStore();
  const { currentSite } = useSiteStore();
  const confirm = useConfirm();
  const { run, isBusy, anyBusy } = useRun();
  const canUpload = hasPermission(user, 'media:upload');
  const canReplace = hasPermission(user, 'media:replace');
  const canDelete = hasPermission(user, 'media:delete');
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(SHOW);
  const [uploading, setUploading] = useState(false);
  const uploadRef = useRef(null);
  const q = useDebounced(query.trim(), 300);

  const { data, loading, error, reload } = useLoad(
    async () => (await api.get(`/sites/${currentSite._id}/media`, { params: { q } })).data.media || [],
    [currentSite?._id, q],
    { enabled: Boolean(currentSite) }
  );

  if (!currentSite) return <NoSite />;

  const handleUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    setUploading(true);
    let done = 0;
    const failed = [];
    for (const file of files) {
      const fd = new FormData();
      fd.append('file', file);
      try {
        await api.post(`/sites/${currentSite._id}/media`, fd);
        done += 1;
      } catch (err) {
        failed.push(`${file.name}: ${errorText(err, 'Upload failed.')}`);
      }
    }
    setUploading(false);
    if (done) addToast(`Uploaded ${done} of ${files.length} file${files.length === 1 ? '' : 's'}.`, 'success');
    failed.forEach((m) => addToast(m, 'error'));
    if (done) reload();
  };

  const handleReplace = async (m, file, input) => {
    if (input) input.value = '';
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    const { ok } = await run(`replace:${m._id}`, () => api.post(`/media/${m._id}/replace`, fd), {
      success: 'Replaced. The new file shows everywhere the old one was used.',
      error: 'Could not replace this file.'
    });
    if (ok) reload();
  };

  const handleDelete = async (m) => {
    const name = m.originalFilename || m.filename;
    let usage = '';
    try {
      const { data: u } = await api.get(`/media/${m._id}/usage`);
      if (u.count > 0) usage = ` It is used on ${u.count} page${u.count === 1 ? '' : 's'} (${u.usedOnPages.slice(0, 3).map((p) => p.title).join(', ')}${u.count > 3 ? ', ...' : ''}).`;
    } catch { /* usage is only a hint */ }
    const ok = await confirm({
      title: 'Delete this file?',
      description: `"${name}" will be removed from the library.${usage}`,
      confirmLabel: 'Delete',
      destructive: true
    });
    if (!ok) return;
    const res = await run(`delete:${m._id}`, () => api.delete(`/media/${m._id}`), { error: 'Could not delete this file.' });
    if (res.ok) {
      addToast(res.data?.message || 'File deleted', res.data?.fileKept ? 'info' : 'success');
      reload();
    }
  };

  const all = data || [];
  const visible = all.slice(0, shown);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pictures and files"
        description="Upload pictures or PDFs, or replace one and it changes everywhere it is used. Files can be up to 15 MB."
        actions={canUpload && (
          <>
            <input ref={uploadRef} type="file" multiple accept="image/*,application/pdf" onChange={handleUpload} className="sr-only" tabIndex={-1} aria-label="Choose files to upload" />
            <Button disabled={uploading} onClick={() => uploadRef.current?.click()}>
              <Upload /> {uploading ? 'Uploading...' : 'Upload files'}
            </Button>
          </>
        )}
      />

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input type="search" aria-label="Search pictures by name or description" className="pl-9" placeholder="Search by name or description" value={query} onChange={(e) => { setQuery(e.target.value); setShown(SHOW); }} />
      </div>

      {loading && !data ? (
        <LoadingState label="Loading pictures" rows={3} />
      ) : error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : all.length === 0 ? (
        <EmptyState icon={ImageIcon} title={q ? 'No file matches your search' : 'No pictures yet'} description={q ? 'Try a different word.' : 'Upload a picture to get started.'} />
      ) : (
        <>
          {error && <p role="alert" className="text-sm text-destructive">{error} <button type="button" className="underline" onClick={reload}>Try again</button></p>}
          <ul className="grid grid-cols-2 gap-4 md:grid-cols-4" aria-busy={loading}>
            {visible.map((m) => {
              const name = m.originalFilename || m.filename;
              const busy = isBusy(`replace:${m._id}`) || isBusy(`delete:${m._id}`);
              return (
                <li key={m._id} className="flex flex-col overflow-hidden rounded-2xl border bg-card">
                  <div className="flex h-36 items-center justify-center overflow-hidden bg-muted">
                    {m.mimeType?.startsWith('image/') ? (
                      <img src={m.url} alt={m.alt || name} loading="lazy" decoding="async" width="240" height="144" className="h-full w-full object-cover" />
                    ) : (
                      <span className="flex flex-col items-center gap-1 text-xs font-semibold uppercase text-muted-foreground"><FileText className="h-6 w-6" aria-hidden="true" />{(m.mimeType || 'file').split('/').pop()}</span>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col justify-between gap-2 p-3">
                    <div className="truncate text-xs font-medium text-foreground" title={name}>{name}</div>
                    <div className="flex items-center justify-between gap-1">
                      {canReplace && (
                        <>
                          <input id={`rep-${m._id}`} type="file" accept="image/*,application/pdf" className="sr-only" tabIndex={-1} aria-label={`Choose a replacement for ${name}`} onChange={(e) => handleReplace(m, e.target.files?.[0], e.target)} />
                          <Button variant="ghost" size="sm" disabled={busy || anyBusy} onClick={() => document.getElementById(`rep-${m._id}`)?.click()}>
                            <RefreshCw /> {isBusy(`replace:${m._id}`) ? 'Replacing...' : 'Replace'}<span className="sr-only"> {name}</span>
                          </Button>
                        </>
                      )}
                      {canDelete && (
                        <Button variant="ghost" size="icon" aria-label={`Delete ${name}`} disabled={busy || anyBusy} onClick={() => handleDelete(m)}>
                          <Trash2 className="text-destructive" />
                        </Button>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          {all.length > shown && (
            <div className="flex flex-col items-center gap-2">
              <p className="text-sm text-muted-foreground">Showing {shown} of {all.length}</p>
              <Button variant="outline" onClick={() => setShown((n) => n + SHOW)}>Show more</Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
