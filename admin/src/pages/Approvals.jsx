import { useEffect, useState } from 'react';
import { Check, X, ExternalLink, Clock } from 'lucide-react';
import { api } from '../api/client';
import { useAuthStore, useSiteStore } from '../store/authStore';
import { useToastStore } from '../components/ui/Toast';
import { hasPermission } from '../utils/permissions';

export function Approvals() {
  const { user } = useAuthStore();
  const { currentSite } = useSiteStore();
  const addToast = useToastStore((s) => s.addToast);

  const [approvals, setApprovals] = useState([]);
  const [statusFilter, setStatusFilter] = useState('pending');
  const [loading, setLoading] = useState(true);

  const canApprove = hasPermission(user, 'pages:approve');
  const canPublish = hasPermission(user, 'pages:publish');

  const load = async () => {
    if (!currentSite) return;
    setLoading(true);
    try {
      const query = statusFilter === 'all' ? '' : `?status=${statusFilter}`;
      const { data } = await api.get(`/sites/${currentSite._id}/approvals${query}`);
      setApprovals(data.approvals || []);
    } catch (err) {
      addToast(err.response?.data?.error?.message || 'Could not load approvals', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [currentSite?._id, statusFilter]);

  const handleApprove = async (item, publish) => {
    try {
      await api.post(`/pages/${item.entityId?._id || item.entityId}/approve`, { publish });
      addToast(publish ? 'Approved and published live!' : 'Page approved!', 'success');
      load();
    } catch (err) {
      addToast(err.response?.data?.error?.message || 'Approval failed', 'error');
    }
  };

  const handleReject = async (item) => {
    const note = window.prompt('Optional feedback note for the author:') ?? '';
    try {
      await api.post(`/pages/${item.entityId?._id || item.entityId}/reject`, { note });
      addToast('Submission rejected', 'info');
      load();
    } catch (err) {
      addToast(err.response?.data?.error?.message || 'Rejection failed', 'error');
    }
  };

  if (!currentSite) {
    return <div className="text-slate-500">Your website is not set up yet. Please contact the NKTT web administrator.</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Approval Queue</h1>
          <p className="text-sm text-slate-500">Review and publish submitted department pages.</p>
        </div>

        <div className="flex items-center gap-1 bg-white border border-slate-200 p-1 rounded-xl">
          {['pending', 'approved', 'rejected', 'all'].map((s) => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize ${
                statusFilter === s ? 'bg-brand-600 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading approvals...</div>
        ) : approvals.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">No {statusFilter === 'all' ? '' : statusFilter} requests found.</div>
        ) : (
          approvals.map((item) => {
            const page = item.entityId;
            return (
              <div key={item._id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-slate-900">{page?.title || 'Untitled Page'}</span>
                    <span className="text-xs text-slate-400">{page?.path}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-semibold capitalize ${
                        item.status === 'approved'
                          ? 'bg-emerald-50 text-emerald-700'
                          : item.status === 'rejected'
                            ? 'bg-rose-50 text-rose-700'
                            : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {item.status}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 flex items-center gap-2">
                    <Clock className="w-3.5 h-3.5" />
                    <span>
                      Submitted by {item.requestedBy?.name || 'Unknown'}
                      {item.requestNote ? ` — "${item.requestNote}"` : ''}
                    </span>
                  </div>
                  {item.reviewNote && (
                    <div className="text-xs text-slate-500">Review note: {item.reviewNote}</div>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {page?.path && (
                    <a
                      href={`/sites/${currentSite.domain}${page.path}?preview=${currentSite.previewToken}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Preview
                    </a>
                  )}
                  {canApprove && item.status === 'pending' && (
                    <>
                      {canPublish && (
                        <button
                          onClick={() => handleApprove(item, true)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Approve & Publish
                        </button>
                      )}
                      <button
                        onClick={() => handleApprove(item, false)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Approve
                      </button>
                      <button
                        onClick={() => handleReject(item)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold"
                      >
                        <X className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
