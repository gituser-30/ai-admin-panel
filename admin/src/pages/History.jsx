import { useState } from 'react';
import { RotateCcw, History as HistoryIcon } from 'lucide-react';
import { api } from '@/api/client';
import { useAuthStore, useSiteStore } from '@/store/authStore';
import { hasPermission } from '@/utils/permissions';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { NativeSelect } from '@/components/ui/native-select';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { LoadingState } from '@/components/common/LoadingState';
import { useConfirm } from '@/components/common/confirm';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { NoSite } from '@/components/content/NoSite';
import { Field } from '@/components/content/Field';
import { useLoad } from '@/components/content/useLoad';
import { useRun } from '@/components/content/useRun';
import { formatDate } from '@/components/content/helpers';

const TYPE_LABELS = {
  page: 'Page',
  block: 'Section',
  'collection-item': 'List item',
  menu: 'Menu',
  theme: 'Colors and fonts',
  'site-snapshot': 'Whole site look'
};

export function History() {
  useDocumentTitle('History and undo');
  const { user } = useAuthStore();
  const { currentSite } = useSiteStore();
  const confirm = useConfirm();
  const { run, isBusy, anyBusy } = useRun();
  const canRestore = hasPermission(user, 'versions:restore');
  const [type, setType] = useState('all');

  const { data, loading, error, reload } = useLoad(
    async () => (await api.get('/versions', { params: { siteId: currentSite._id } })).data.versions || [],
    [currentSite?._id],
    { enabled: Boolean(currentSite) }
  );

  if (!currentSite) return <NoSite />;

  const versions = (data || []).filter((v) => type === 'all' || v.entityType === type);

  const handleRestore = async (v) => {
    const ok = await confirm({
      title: 'Go back to this version?',
      description: `${TYPE_LABELS[v.entityType] || 'This item'} saved on ${formatDate(v.createdAt)} will replace what is there now. The current version is not kept, so this cannot be undone with one click.`,
      confirmLabel: 'Restore this version',
      destructive: true
    });
    if (!ok) return;
    const res = await run(`restore:${v._id}`, () => api.post(`/versions/${v._id}/restore`), {
      success: 'Restored. The website now shows this version.',
      error: 'Could not restore this version.'
    });
    if (res.ok) reload();
  };

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader
        title="History and undo"
        description="Go back to an earlier version of a page, a section or the site's look. The 50 most recent changes are shown."
      />

      <Field label="Show">
        <NativeSelect className="sm:max-w-xs" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="all">Everything</option>
          {Object.entries(TYPE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </NativeSelect>
      </Field>

      {loading && !data ? (
        <LoadingState label="Loading history" rows={4} />
      ) : error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : versions.length === 0 ? (
        <EmptyState
          icon={HistoryIcon}
          title={type === 'all' ? 'No saved history yet' : 'Nothing of this kind in the history'}
          description="Earlier versions appear here after pages are saved or published."
        />
      ) : (
        <ul className="divide-y rounded-2xl border bg-card" aria-busy={loading}>
          {versions.map((v) => (
            <li key={v._id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-start gap-3">
                <HistoryIcon className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
                    <span className="break-words">{v.note || 'Saved change'}</span>
                    <Badge variant="secondary">{TYPE_LABELS[v.entityType] || v.entityType}</Badge>
                    {v.isOriginalClone && <Badge>Original version</Badge>}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {formatDate(v.createdAt)}{v.createdBy?.name ? ` by ${v.createdBy.name}` : ''}
                  </p>
                </div>
              </div>
              {canRestore && (
                <Button variant="outline" size="sm" disabled={anyBusy} onClick={() => handleRestore(v)}>
                  <RotateCcw /> {isBusy(`restore:${v._id}`) ? 'Restoring...' : 'Restore'}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
