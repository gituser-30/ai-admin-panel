import { useCallback, useEffect, useMemo, useState } from 'react';
import { Sparkles, Link2, Trash2, Save, Search as SearchIcon, ChevronLeft, ChevronRight } from 'lucide-react';
import { api } from '@/api/client';
import { getErrorMessage } from '@/lib/api';
import { useAuthStore, useSiteStore } from '@/store/authStore';
import { addToast } from '@/components/ui/Toast';
import { hasPermission } from '@/utils/permissions';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useConfirm } from '@/components/common/confirm';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { LoadingState } from '@/components/common/LoadingState';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { NativeSelect } from '@/components/ui/native-select';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field } from '@/components/settings/Field';
import { SerpPreview } from '@/components/settings/SerpPreview';
import { useUnsavedGuard } from '@/components/settings/useUnsavedGuard';

const PAGE_SIZE = 20;
const TITLE_MAX = 60;
const DESC_MAX = 155;
const norm = (s) => (s || '').trim().toLowerCase();

function Counter({ value, max, id }) {
  const n = value.length;
  const over = n > max;
  return (
    <span id={id} className={over ? 'text-xs font-medium text-amber-700' : 'text-xs text-muted-foreground'}>
      {n} of {max} letters{over ? ' (Google may cut the end)' : ''}
    </span>
  );
}

function PageSeoCard({ p, edit, onChange, onSave, onSuggest, canWrite, canAi, siteDomain, flags, saving }) {
  const title = edit?.metaTitle ?? p.seo?.metaTitle ?? '';
  const desc = edit?.metaDescription ?? p.seo?.metaDescription ?? '';
  const changed = Boolean(edit);
  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="font-semibold">{p.title}</div>
            <div className="break-all text-xs text-muted-foreground">{p.path}</div>
            <div className="mt-1 flex flex-wrap gap-1">
              {flags.noTitle && <Badge variant="warning">No Google title</Badge>}
              {flags.noDesc && <Badge variant="warning">No description</Badge>}
              {flags.dupTitle && <Badge variant="destructive">Title used on another page</Badge>}
              {flags.dupDesc && <Badge variant="destructive">Description used on another page</Badge>}
            </div>
          </div>
          {canWrite && (
            <div className="flex gap-2">
              {canAi && (
                <Button variant="outline" size="sm" onClick={() => onSuggest(p)}>
                  <Sparkles /> Suggest
                </Button>
              )}
              <Button size="sm" disabled={!changed || saving} onClick={() => onSave(p)}>
                <Save /> {saving ? 'Saving...' : 'Save'}
              </Button>
            </div>
          )}
        </div>
        <div className="grid gap-3 lg:grid-cols-2">
          <Field id={`t-${p._id}`} label="Google title" help="Leave empty to use the page name.">
            <Input id={`t-${p._id}`} disabled={!canWrite} value={title} onChange={(e) => onChange(p, { metaTitle: e.target.value })} aria-describedby={`tc-${p._id}`} />
            <Counter id={`tc-${p._id}`} value={title} max={TITLE_MAX} />
          </Field>
          <Field id={`d-${p._id}`} label="Google description" help="One or two sentences about this page.">
            <Textarea id={`d-${p._id}`} rows={2} disabled={!canWrite} value={desc} onChange={(e) => onChange(p, { metaDescription: e.target.value })} aria-describedby={`dc-${p._id}`} />
            <Counter id={`dc-${p._id}`} value={desc} max={DESC_MAX} />
          </Field>
        </div>
        <SerpPreview title={title || p.title} url={`${siteDomain}${p.path}`} description={desc} />
      </CardContent>
    </Card>
  );
}

export function Seo() {
  useDocumentTitle('Google & sharing');
  const { user } = useAuthStore();
  const { currentSite } = useSiteStore();
  const confirm = useConfirm();
  const canWrite = hasPermission(user, 'seo:write');
  const canAi = hasPermission(user, 'ai:use');

  const [pages, setPages] = useState([]);
  const [redirects, setRedirects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [edits, setEdits] = useState({});
  const [savingId, setSavingId] = useState(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const [pageNo, setPageNo] = useState(1);
  const [fromPath, setFromPath] = useState('');
  const [toPath, setToPath] = useState('');
  const [addingRedirect, setAddingRedirect] = useState(false);
  const [brokenLinks, setBrokenLinks] = useState(null);
  const [checking, setChecking] = useState(false);

  const load = useCallback(async () => {
    if (!currentSite) return;
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get(`/sites/${currentSite._id}/seo`);
      setPages(data.pages || []);
      setRedirects(data.redirects || []);
      setEdits({});
    } catch (err) {
      setError(getErrorMessage(err, 'We could not load the Google settings.'));
    } finally {
      setLoading(false);
    }
  }, [currentSite?._id]);

  useEffect(() => {
    load();
  }, [load]);

  useUnsavedGuard(Object.keys(edits).length > 0);

  const valueOf = (p, k) => edits[p._id]?.[k] ?? p.seo?.[k] ?? '';
  const flagsById = useMemo(() => {
    const t = new Map();
    const d = new Map();
    for (const p of pages) {
      const tt = norm(valueOf(p, 'metaTitle') || p.title);
      const dd = norm(valueOf(p, 'metaDescription'));
      t.set(tt, (t.get(tt) || 0) + 1);
      if (dd) d.set(dd, (d.get(dd) || 0) + 1);
    }
    const out = new Map();
    for (const p of pages) {
      const tt = norm(valueOf(p, 'metaTitle') || p.title);
      const dd = norm(valueOf(p, 'metaDescription'));
      out.set(p._id, {
        noTitle: !valueOf(p, 'metaTitle').trim(),
        noDesc: !dd,
        dupTitle: (t.get(tt) || 0) > 1,
        dupDesc: dd ? (d.get(dd) || 0) > 1 : false
      });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pages, edits]);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return pages.filter((p) => {
      const fl = flagsById.get(p._id) || {};
      if (filter === 'noTitle' && !fl.noTitle) return false;
      if (filter === 'noDesc' && !fl.noDesc) return false;
      if (filter === 'dupTitle' && !fl.dupTitle) return false;
      if (filter === 'dupDesc' && !fl.dupDesc) return false;
      if (filter === 'changed' && !edits[p._id]) return false;
      return !s || p.title?.toLowerCase().includes(s) || p.path?.toLowerCase().includes(s);
    });
  }, [pages, q, filter, flagsById, edits]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(pageNo, pageCount);
  const visible = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  const change = (p, patch) =>
    setEdits((prev) => ({ ...prev, [p._id]: { ...prev[p._id], ...patch } }));

  const save = async (p) => {
    const e = edits[p._id];
    if (!e) return;
    setSavingId(p._id);
    try {
      const seo = { ...e };
      await api.patch(`/pages/${p._id}`, { seo });
      setPages((prev) => prev.map((x) => (x._id === p._id ? { ...x, seo: { ...x.seo, ...seo } } : x)));
      setEdits((prev) => {
        const { [p._id]: _gone, ...rest } = prev;
        return rest;
      });
      addToast(`Saved Google details for "${p.title}".`, 'success');
    } catch (err) {
      addToast(getErrorMessage(err, `Could not save "${p.title}".`), 'error');
    } finally {
      setSavingId(null);
    }
  };

  const suggest = async (p) => {
    try {
      const { data } = await api.post('/ai/seo', { pageTitle: p.title, pageText: valueOf(p, 'metaDescription') || p.title });
      if (data.result) change(p, { metaTitle: data.result.metaTitle, metaDescription: data.result.metaDescription });
      else addToast('No suggestion came back. Please write it yourself.', 'error');
    } catch (err) {
      addToast(getErrorMessage(err, 'The suggestion helper is not available right now.'), 'error');
    }
  };

  const addRedirect = async (e) => {
    e.preventDefault();
    setAddingRedirect(true);
    try {
      await api.post(`/sites/${currentSite._id}/redirects`, { fromPath: fromPath.trim(), toPath: toPath.trim() });
      setFromPath('');
      setToPath('');
      addToast('Redirect added.', 'success');
      const { data } = await api.get(`/sites/${currentSite._id}/seo`);
      setRedirects(data.redirects || []);
    } catch (err) {
      addToast(getErrorMessage(err, 'Could not add the redirect.'), 'error');
    } finally {
      setAddingRedirect(false);
    }
  };

  const removeRedirect = async (r) => {
    const ok = await confirm({
      title: 'Remove this redirect?',
      description: `Visitors who open ${r.fromPath} will no longer be sent to ${r.toPath}.`,
      confirmLabel: 'Remove',
      destructive: true
    });
    if (!ok) return;
    try {
      await api.delete(`/redirects/${r._id}`);
      setRedirects((prev) => prev.filter((x) => x._id !== r._id));
      addToast('Redirect removed.', 'success');
    } catch (err) {
      addToast(getErrorMessage(err, 'Could not remove the redirect.'), 'error');
    }
  };

  const checkLinks = async () => {
    setChecking(true);
    try {
      const { data } = await api.get(`/sites/${currentSite._id}/link-check`);
      setBrokenLinks(data.broken || []);
    } catch (err) {
      addToast(getErrorMessage(err, 'Could not check the links.'), 'error');
    } finally {
      setChecking(false);
    }
  };

  if (!currentSite) return <EmptyState title="Your website is not set up yet" description="Please contact the NKTT web administrator." />;

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title="Google & sharing"
        description="Choose the title and description Google shows for each page."
        actions={
          <Button variant="outline" onClick={checkLinks} disabled={checking}>
            <Link2 /> {checking ? 'Checking...' : 'Check for broken links'}
          </Button>
        }
      />

      {!canWrite && (
        <p className="rounded-lg border bg-secondary p-3 text-sm">You can look at these settings but not change them.</p>
      )}

      {brokenLinks !== null && (
        <Card>
          <CardContent className="p-4 text-sm" role="status">
            {brokenLinks.length === 0 ? (
              <span className="font-medium text-emerald-700">All links inside the website look good.</span>
            ) : (
              <div className="space-y-1 text-amber-800">
                <div className="font-semibold">{brokenLinks.length} link(s) point to a page that does not exist:</div>
                {brokenLinks.map((b, i) => (
                  <div key={i} className="break-all text-xs">
                    {b.blockName}: {b.url}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {loading ? (
        <LoadingState label="Loading pages" />
      ) : error ? (
        <ErrorState title="We could not load this page" message={error} onRetry={load} />
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <Field id="seo-q" label="Find a page" className="min-w-[200px] flex-1">
              <div className="relative">
                <SearchIcon className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                <Input id="seo-q" className="pl-9" value={q} onChange={(e) => { setQ(e.target.value); setPageNo(1); }} placeholder="Page name or address" />
              </div>
            </Field>
            <Field id="seo-filter" label="Show" className="w-full sm:w-72">
              <NativeSelect id="seo-filter" value={filter} onChange={(e) => { setFilter(e.target.value); setPageNo(1); }}>
                <option value="all">All pages ({pages.length})</option>
                <option value="noTitle">Pages with no Google title</option>
                <option value="noDesc">Pages with no description</option>
                <option value="dupTitle">Pages sharing a title</option>
                <option value="dupDesc">Pages sharing a description</option>
                <option value="changed">My unsaved changes ({Object.keys(edits).length})</option>
              </NativeSelect>
            </Field>
          </div>

          {filtered.length === 0 ? (
            <EmptyState title="No pages match" description="Change the search or the filter above." />
          ) : (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground" aria-live="polite">
                Showing {(current - 1) * PAGE_SIZE + 1} to {Math.min(current * PAGE_SIZE, filtered.length)} of {filtered.length} pages
              </p>
              {visible.map((p) => (
                <PageSeoCard
                  key={p._id}
                  p={p}
                  edit={edits[p._id]}
                  onChange={change}
                  onSave={save}
                  onSuggest={suggest}
                  canWrite={canWrite}
                  canAi={canAi}
                  siteDomain={currentSite.domain}
                  flags={flagsById.get(p._id) || {}}
                  saving={savingId === p._id}
                />
              ))}
              {pageCount > 1 && (
                <div className="flex items-center justify-between gap-2">
                  <Button variant="outline" disabled={current <= 1} onClick={() => setPageNo(current - 1)}>
                    <ChevronLeft /> Previous
                  </Button>
                  <span className="text-sm">
                    Page {current} of {pageCount}
                  </span>
                  <Button variant="outline" disabled={current >= pageCount} onClick={() => setPageNo(current + 1)}>
                    Next <ChevronRight />
                  </Button>
                </div>
              )}
            </div>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Redirects (old address to new address)</CardTitle>
              <CardDescription>When someone opens an old address, they are sent to the new one. Use addresses like /old-page.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {canWrite && (
                <form onSubmit={addRedirect} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                  <Field id="rd-from" label="Old address">
                    <Input id="rd-from" required value={fromPath} onChange={(e) => setFromPath(e.target.value)} placeholder="/old-page" />
                  </Field>
                  <Field id="rd-to" label="Send visitors to">
                    <Input id="rd-to" required value={toPath} onChange={(e) => setToPath(e.target.value)} placeholder="/new-page" />
                  </Field>
                  <Button type="submit" disabled={addingRedirect}>
                    {addingRedirect ? 'Adding...' : 'Add redirect'}
                  </Button>
                </form>
              )}
              {redirects.length === 0 ? (
                <p className="text-sm text-muted-foreground">No redirects yet.</p>
              ) : (
                <ul className="divide-y rounded-lg border">
                  {redirects.map((r) => (
                    <li key={r._id} className="flex items-center justify-between gap-2 p-3 text-sm">
                      <span className="min-w-0 break-all">
                        <strong>{r.fromPath}</strong> to {r.toPath}
                      </span>
                      {canWrite && (
                        <Button variant="ghost" size="icon" aria-label={`Remove redirect from ${r.fromPath}`} onClick={() => removeRedirect(r)}>
                          <Trash2 />
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
