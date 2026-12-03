import { useEffect, useState } from 'react';
import { Download, MailCheck, MessageSquare } from 'lucide-react';
import { api } from '../api/client';
import { useSiteStore } from '../store/authStore';

export function Forms() {
  const { currentSite } = useSiteStore();
  const [forms, setForms] = useState([]);
  const [selectedForm, setSelectedForm] = useState(null);
  const [submissions, setSubmissions] = useState([]);

  useEffect(() => {
    if (!currentSite) return;
    api.get(`/sites/${currentSite._id}/forms`).then(({ data }) => {
      setForms(data.forms || []);
      if (data.forms?.length) setSelectedForm(data.forms[0]);
    });
  }, [currentSite?._id]);

  useEffect(() => {
    if (!selectedForm) return;
    api.get(`/forms/${selectedForm._id}/submissions`).then(({ data }) => {
      setSubmissions(data.submissions || []);
    });
  }, [selectedForm?._id]);

  const markRead = async (subId) => {
    await api.patch(`/submissions/${subId}`, { status: 'read' });
    setSubmissions((prev) => prev.map((s) => (s._id === subId ? { ...s, status: 'read' } : s)));
  };

  if (!currentSite) return <div className="text-slate-500">Select a website first.</div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Forms & Messages</h1>
          <p className="text-sm text-slate-500">View messages visitors have sent through your website forms.</p>
        </div>
        {selectedForm && (
          <a
            href={`/api/forms/${selectedForm._id}/export.csv`}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="w-4 h-4" />
            Download CSV
          </a>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
          <div className="font-bold text-sm text-slate-800 mb-2">Website Forms</div>
          {forms.length === 0 ? (
            <div className="text-sm text-slate-400">No forms detected on this site yet.</div>
          ) : (
            forms.map((f) => (
              <button
                key={f._id}
                onClick={() => setSelectedForm(f)}
                className={`w-full text-left px-3 py-2.5 rounded-xl text-sm font-medium flex items-center justify-between ${
                  selectedForm?._id === f._id ? 'bg-brand-50 text-brand-700' : 'hover:bg-slate-50 text-slate-700'
                }`}
              >
                <span className="flex items-center gap-2">
                  <MessageSquare className="w-4 h-4" />
                  {f.name}
                </span>
                {f.unreadCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-xs font-bold">
                    {f.unreadCount}
                  </span>
                )}
              </button>
            ))
          )}
        </div>

        <div className="md:col-span-2 bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
          {submissions.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">No messages received yet.</div>
          ) : (
            submissions.map((sub) => (
              <div key={sub._id} className="p-4 flex items-start justify-between gap-4">
                <div className="space-y-1 text-sm">
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        sub.status === 'new' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {sub.status === 'new' ? 'New' : 'Read'}
                    </span>
                    <span className="text-xs text-slate-400">{new Date(sub.createdAt).toLocaleString()}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 pt-1">
                    {Object.entries(sub.data || {}).map(([k, v]) => (
                      <div key={k} className="text-xs">
                        <span className="font-semibold text-slate-600">{k}:</span>{' '}
                        <span className="text-slate-900">{String(v)}</span>
                      </div>
                    ))}
                  </div>
                </div>
                {sub.status === 'new' && (
                  <button
                    onClick={() => markRead(sub._id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 text-xs font-medium text-slate-700 hover:bg-slate-200"
                  >
                    <MailCheck className="w-3.5 h-3.5" />
                    Mark read
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
