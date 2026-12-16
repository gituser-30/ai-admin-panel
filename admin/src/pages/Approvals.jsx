import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, X, ExternalLink, Clock, CheckSquare, Pencil } from 'lucide-react';
import { api } from '@/api/client';
import { useAuthStore, useSiteStore } from '@/store/authStore';
import { hasPermission } from '@/utils/permissions';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { LoadingState } from '@/components/common/LoadingState';
import { useConfirm, usePrompt } from '@/components/common/confirm';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { NoSite } from '@/components/content/NoSite';
import { useLoad } from '@/components/content/useLoad';
import { useRun } from '@/components/content/useRun';
import { formatDate } from '@/components/content/helpers';

const FILTERS = [
  { value: 'pending', label: 'Waiting' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Sent back' },
  { value: 'all', label: 'All' }
];

const STATUS = {
  pending: { label: 'Waiting for review', variant: 'default' },
  approved: { label: 'Approved', variant: 'success' },
  rejected: { label: 'Sent back for changes', variant: 'destructive' },
  cancelled: { label: 'Withdrawn', variant: 'secondary' }
};

export function Approvals() {
  const { user } = useAuthStore();
  const { currentSite } = useSiteStore();
  const confirm = useConfirm();
  const prompt = usePrompt();
  const { run, isBusy } = useRun();

  const canApprove = hasPermission(user, 'pages:approve');
  const canPublish = hasPermission(user, 'pages:publish');
  // Editors who can only submit pages see their own submissions, read only.
  const mine = !canApprove;
  const [statusFilter, setStatusFilter] = useState(mine ? 'all' : 'pending');

  useDocumentTitle(mine ? 'My submissions' : 'Approvals');

  const { data, loading, error, reload } = useLoad(
    async () => {
      const query = statusFilter === 'all' ? '' : `?status=${statusFilter}`;
      const res = await api.get(`/sites/${currentSite._id}/approvals${query}`);
      return res.data.approvals || [];
    },
    [currentSite?._id, statusFilter],
    { enabled: Boolean(currentSite) }
  );

  if (!currentSite) return <NoSite />;

  const all = data || [];
  const items = mine ? all.filter((a) => String(a.requestedBy?._id || a.requestedBy) === String(user?._id)) : all;
  const pageIdOf = (item) => item.entityId?._id || item.entityId;
  const previewHref = (page) => `/sites/${currentSite.domain}${page.path}?preview=${currentSite.previewToken}`;

  const handleApprove = async (item, publish) => {
    const title = item.entityId?.title || 'this page';
    if (publish) {
      const ok = await confirm({
        title: 'Approve and publish?',
        description: `"${title}" will go live on the website straight away.`,
        confirmLabel: 'Approve and publish'
      });
      if (!ok) return;
    }
    const { ok } = await run(`approve:${item._id}`, () => api.post(`/pages/${pageIdOf(item)}/approve`, { publish }), {
      success: publish ? 'Approved and published. The page is live.' : 'Approved. The page is still a draft until someone publishes it.',
      error: 'Could not approve this page.'
    });
    if (ok) reload();
  };

  const handleReject = async (item) => {
    const note = await prompt({
      title: 'Send back for changes',
      description: `"${item.entityId?.title || 'This page'}" goes back to ${item.requestedBy?.name || 'the author'}.`,
      label: 'Note for the author (optional)',
      submitLabel: 'Send back',
      destructive: true
    });
    if (note === null) return; // cancelled: nothing is rejected
    const { ok } = await run(`reject:${item._id}`, () => api.post(`/pages/${pageIdOf(item)}/reject`, { note: note.trim() }), {
      success: 'Sent back to the author.',
      successType: 'info',
      error: 'Could not send this page back.'
    });
    if (ok) reload();
  };

  const title = mine ? 'My submissions' : 'Approvals';
  const description = mine
    ? 'Pages you sent for review, and what the reviewer said.'
    : 'Review pages that staff have submitted, then approve, publish or send them back.';

  return (
    <div className="space-y-6">
      <PageHeader
        title={title}
        description={description}
        actions={
          <Tabs value={statusFilter} onValueChange={setStatusFilter}>
            <TabsList aria-label="Filter by status">
              {FILTERS.map((f) => (
                <TabsTrigger key={f.value} value={f.value}>{f.label}</TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        }
      />

      {loading && !data ? (
        <LoadingState label="Loading submissions" rows={3} />
      ) : error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={CheckSquare}
          title={statusFilter === 'pending' ? 'Nothing is waiting for review' : mine ? 'You have not submitted any pages yet' : 'No submissions here'}
          description={
            mine
              ? 'Edit a page, then choose "Send for review" on the Pages screen. You will see the answer here.'
              : statusFilter === 'pending'
                ? 'New submissions from staff will appear here.'
                : 'Try another filter above.'
          }
          action={mine ? <Button asChild variant="outline"><Link to="/pages">Go to Pages</Link></Button> : undefined}
        />
      ) : (
        <div className="rounded-2xl border bg-card" aria-busy={loading}>
          {error && <p role="alert" className="border-b bg-destructive/5 px-4 py-2 text-sm text-destructive">{error} <button type="button" className="underline" onClick={reload}>Try again</button></p>}
          <ul className="divide-y">
            {items.map((item) => {
              const page = item.entityId;
              const st = STATUS[item.status] || { label: item.status, variant: 'secondary' };
              const ownSubmission = String(item.requestedBy?._id || item.requestedBy) === String(user?._id) && user?.role !== 'superadmin';
              const acting = isBusy(`approve:${item._id}`) || isBusy(`reject:${item._id}`);
              return (
                <li key={item._id} className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-foreground break-words">{page?.title || 'This page no longer exists'}</span>
                      {page?.path && <span className="text-xs text-muted-foreground break-all">{page.path}</span>}
                      <Badge variant={st.variant}>{st.label}</Badge>
                    </div>
                    <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
                      <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        Sent {formatDate(item.createdAt)} by {item.requestedBy?.name || 'someone'}
                        {item.requestNote ? `: "${item.requestNote}"` : ''}
                      </span>
                    </p>
                    {item.reviewNote && (
                      <p className="text-sm text-foreground">
                        <span className="font-medium">Reviewer note{item.reviewedBy?.name ? ` (${item.reviewedBy.name})` : ''}:</span> {item.reviewNote}
                      </p>
                    )}
                    {canApprove && item.status === 'pending' && ownSubmission && (
                      <p className="text-xs text-muted-foreground">You sent this page yourself, so another reviewer needs to approve it.</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {mine && page?._id && item.status === 'rejected' && (
                      <Button asChild size="sm" variant="outline">
                        <Link to={`/pages/${page._id}/edit`}><Pencil /> Edit page</Link>
                      </Button>
                    )}
                    {page?.path && (
                      <Button asChild size="sm" variant="outline">
                        <a href={previewHref(page)} target="_blank" rel="noreferrer">
                          <ExternalLink /> Preview<span className="sr-only"> {page.title} (opens in a new tab)</span>
                        </a>
                      </Button>
                    )}
                    {canApprove && item.status === 'pending' && !ownSubmission && page?._id && (
                      <>
                        {canPublish && (
                          <Button size="sm" disabled={acting} onClick={() => handleApprove(item, true)}>
                            <Check /> {isBusy(`approve:${item._id}`) ? 'Working...' : 'Approve and publish'}
                          </Button>
                        )}
                        <Button size="sm" variant="secondary" disabled={acting} onClick={() => handleApprove(item, false)}>
                          <Check /> Approve
                        </Button>
                        <Button size="sm" variant="outline" className="text-destructive" disabled={acting} onClick={() => handleReject(item)}>
                          <X /> Send back
                        </Button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
