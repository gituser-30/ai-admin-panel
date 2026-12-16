import { useEffect, useState } from 'react';
import { ScrollText, Search, RefreshCw, ShieldAlert } from 'lucide-react';
import { api } from '../api/client';
import { ErrorState } from '@/components/common/ErrorState';
import { useAuthStore, useSiteStore } from '../store/authStore';

function getActionBadge(action = '') {
  if (action.includes('delete') || action.includes('trash') || action.includes('reject')) {
    return 'bg-rose-50 text-rose-700 border-rose-200';
  }
  if (action.includes('create') || action.includes('publish') || action.includes('approve')) {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  }
  if (action.includes('update') || action.includes('restore')) {
    return 'bg-indigo-50 text-indigo-700 border-indigo-200';
  }
  if (action.includes('login')) {
    return 'bg-amber-50 text-amber-700 border-amber-200';
  }
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

export function AuditLogs() {
  const { user } = useAuthStore();
  const { currentSite } = useSiteStore();
  const [logs, setLogs] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [visibleCount, setVisibleCount] = useState(15);

  const load = async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const params = new URLSearchParams();
      if (currentSite?._id) params.set('siteId', currentSite._id);
      if (search.trim()) params.set('q', search.trim());
      params.set('limit', '150');
      const { data } = await api.get(`/audit-logs?${params.toString()}`);
      setLogs(data.logs || []);
      setVisibleCount(15);
    } catch {
      setLogs([]);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user?.role === 'superadmin') {
      load();
    }
  }, [user?.role, currentSite?._id]);

  if (user?.role !== 'superadmin') {
    return (
      <div className="max-w-lg mx-auto mt-16 bg-white rounded-2xl border border-rose-200 p-8 text-center shadow-sm">
        <ShieldAlert className="w-10 h-10 text-rose-500 mx-auto mb-3" />
        <h1 className="text-lg font-bold text-slate-900">Superadmin Access Only</h1>
        <p className="text-sm text-slate-500 mt-1">
          Audit logs are restricted to Superadmin accounts.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-6xl space-y-6">
      <div className="relative overflow-hidden bg-gradient-to-br from-indigo-950 via-slate-900 to-violet-950 rounded-3xl p-7 text-white shadow-lg flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center text-indigo-200 shrink-0">
            <ScrollText className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight bg-gradient-to-r from-white via-indigo-100 to-violet-200 bg-clip-text text-transparent">
              System Audit Logs
            </h1>
            <p className="text-xs text-slate-300/90 mt-0.5">
              Superadmin-only trail of every edit, update, publish, login, and account change.
            </p>
          </div>
        </div>

        <button
          onClick={load}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Activity Trail</h2>
            <p className="text-xs text-slate-500">Showing {logs.length} recent events</p>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              load();
            }}
            className="flex items-center gap-2 w-full sm:w-auto"
          >
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter by action or entity..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>
            <button
              type="submit"
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
            >
              Search
            </button>
          </form>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3.5 px-6">Time</th>
                <th className="py-3.5 px-4">User</th>
                <th className="py-3.5 px-4">Action</th>
                <th className="py-3.5 px-4">Entity</th>
                <th className="py-3.5 px-4">Details</th>
                <th className="py-3.5 px-6 text-right">IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    Loading audit logs...
                  </td>
                </tr>
              ) : loadError ? (
                <tr>
                  <td colSpan={6} className="p-4">
                    <ErrorState title="We could not load the activity log" onRetry={load} />
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    No audit log entries found.
                  </td>
                </tr>
              ) : (
                logs.slice(0, visibleCount).map((log) => (
                  <tr key={log._id} className="hover:bg-indigo-50/30 transition-colors">
                    <td className="py-3 px-6 text-slate-500 whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{log.userId?.name || 'System'}</div>
                      <div className="text-[11px] text-slate-400">{log.userId?.email || '—'}</div>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${getActionBadge(
                          log.action
                        )}`}
                      >
                        {log.action}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      {log.entityType || '—'}
                      {log.entityId ? <span className="text-slate-400 ml-1">({String(log.entityId).slice(-6)})</span> : ''}
                    </td>
                    <td className="py-3 px-4 text-slate-500 max-w-xs truncate">
                      {log.details && Object.keys(log.details).length > 0
                        ? JSON.stringify(log.details)
                        : '—'}
                    </td>
                    <td className="py-3 px-6 text-right text-slate-400 font-mono">
                      {log.ip || '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {logs.length > 15 && (
          <div className="px-6 py-3.5 border-t border-slate-100 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-slate-500">
              Showing {Math.min(visibleCount, logs.length)} of {logs.length} entries
            </span>
            <div className="flex items-center gap-2">
              {visibleCount > 15 && (
                <button
                  onClick={() => setVisibleCount(15)}
                  className="px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors"
                >
                  View Less
                </button>
              )}
              {visibleCount < logs.length && (
                <button
                  onClick={() => setVisibleCount((c) => Math.min(c + 15, logs.length))}
                  className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-xs font-semibold text-white transition-colors"
                >
                  View More (+{Math.min(15, logs.length - visibleCount)})
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
