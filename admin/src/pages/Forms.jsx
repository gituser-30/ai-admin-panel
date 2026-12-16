import { useEffect, useState } from 'react';
import {
  Download,
  MailCheck,
  MessageSquare,
  Plus,
  Settings,
  Trash2,
  Archive,
  Search,
  LayoutGrid,
  Save
} from 'lucide-react';
import { api } from '../api/client';
import { useAuthStore, useSiteStore } from '../store/authStore';
import { useToastStore } from '../components/ui/Toast';
import { hasPermission } from '../utils/permissions';
import { useConfirm } from '@/components/common/confirm';
import { ErrorState } from '@/components/common/ErrorState';
import { errorText } from '@/components/content/helpers';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';

export function Forms() {
  const { user } = useAuthStore();
  const { currentSite } = useSiteStore();
  const addToast = useToastStore((s) => s.addToast);
  const confirm = useConfirm();
  useDocumentTitle('Forms and messages');
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  const canReadSubs = hasPermission(user, 'forms:submissions_read');
  // Runs a write; shows the real error and never a false success.
  const attempt = async (fn, failMsg) => {
    if (busy) return false;
    setBusy(true);
    try { await fn(); return true; } catch (err) { addToast(errorText(err, failMsg), 'error'); return false; } finally { setBusy(false); }
  };

  const canWriteForm = hasPermission(user, 'forms:write');
  const canUpdateSub = hasPermission(user, 'forms:submissions_update');
  const canExport = hasPermission(user, 'forms:export');

  const [forms, setForms] = useState([]);
  const [pages, setPages] = useState([]);
  const [selectedForm, setSelectedForm] = useState(null);
  const [submissions, setSubmissions] = useState([]);
  const [activeTab, setActiveTab] = useState('messages'); // 'messages' | 'settings'
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'new' | 'read' | 'archived'
  const [searchQuery, setSearchQuery] = useState('');

  // Create form modal
  const [showNewForm, setShowNewForm] = useState(false);
  const [newFormName, setNewFormName] = useState('');
  const [newFormEmail, setNewFormEmail] = useState('');

  // Place on page modal
  const [showPlaceModal, setShowPlaceModal] = useState(false);
  const [targetPageId, setTargetPageId] = useState('');

  // Form settings state
  const [formSettings, setFormSettings] = useState({
    name: '',
    successMessage: '',
    redirectUrl: '',
    emailToText: '',
    honeypot: true
  });

  const loadForms = async () => {
    if (!currentSite) return;
    setLoadError('');
    let formsRes; let pagesRes;
    try {
      [formsRes, pagesRes] = await Promise.all([
        api.get(`/sites/${currentSite._id}/forms`),
        api.get(`/sites/${currentSite._id}/pages`).catch(() => ({ data: { pages: [] } }))
      ]);
    } catch (err) {
      setLoadError(errorText(err, 'We could not load the forms.'));
      return;
    }
    const list = formsRes.data.forms || [];
    setForms(list);
    setPages(pagesRes.data.pages || []);
    if (pagesRes.data.pages?.length && !targetPageId) {
      setTargetPageId(pagesRes.data.pages[0]._id);
    }
    if (list.length > 0) {
      const match = list.find((f) => f._id === selectedForm?._id) || list[0];
      setSelectedForm(match);
    } else {
      setSelectedForm(null);
    }
  };

  const loadSubmissions = async (formId) => {
    if (!formId || !canReadSubs) { setSubmissions([]); return; }
    try {
      const { data } = await api.get(`/forms/${formId}/submissions`);
      setSubmissions(data.submissions || []);
    } catch (err) {
      setSubmissions([]);
      addToast(errorText(err, 'We could not load the messages.'), 'error');
    }
  };

  useEffect(() => {
    loadForms();
  }, [currentSite?._id]);

  useEffect(() => {
    if (!selectedForm) return;
    loadSubmissions(selectedForm._id);
    setFormSettings({
      name: selectedForm.name || '',
      successMessage: selectedForm.successMessage || '',
      redirectUrl: selectedForm.redirectUrl || '',
      emailToText: (selectedForm.emailTo || []).join(', '),
      honeypot: selectedForm.honeypot !== false
    });
  }, [selectedForm?._id]);

  const handleCreateForm = async (e) => {
    e.preventDefault();
    if (!newFormName.trim()) return;
    const ok = await attempt(async () => {
    const { data } = await api.post(`/sites/${currentSite._id}/forms`, {
      name: newFormName.trim(),
      emailTo: newFormEmail
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      fields: [
        { name: 'name', label: 'Your Name', type: 'text', required: true },
        { name: 'email', label: 'Email Address', type: 'email', required: true },
        { name: 'phone', label: 'Phone Number', type: 'text', required: false },
        { name: 'message', label: 'Message', type: 'textarea', required: true }
      ]
    });
    setShowNewForm(false);
    setNewFormName('');
    setNewFormEmail('');
    await loadForms();
    setSelectedForm(data.form);
    addToast('New form created!', 'success');
    }, 'Could not create the form.');
    return ok;
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    if (!selectedForm) return;
    await attempt(async () => {
    const { data } = await api.patch(`/forms/${selectedForm._id}`, {
      name: formSettings.name,
      successMessage: formSettings.successMessage,
      redirectUrl: formSettings.redirectUrl,
      honeypot: formSettings.honeypot,
      emailTo: formSettings.emailToText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    });
    setSelectedForm(data.form);
    setForms((prev) => prev.map((f) => (f._id === data.form._id ? { ...f, ...data.form } : f)));
    addToast('Form settings saved!', 'success');
    }, 'Could not save the form settings.');
  };

  const handleDeleteForm = async (form) => {
    if (!(await confirm({ title: 'Delete this form?', description: `"${form.name}" and all its messages will be deleted for good.`, confirmLabel: 'Delete form', destructive: true }))) return;
    const ok = await attempt(() => api.delete(`/forms/${form._id}`), 'Could not delete the form.');
    if (ok) { addToast('Form deleted', 'info'); loadForms(); }
  };

  const updateSubStatus = async (subId, status) => {
    const ok = await attempt(() => api.patch(`/submissions/${subId}`, { status }), 'Could not update the message.');
    if (!ok) return;
    setSubmissions((prev) => prev.map((s) => (s._id === subId ? { ...s, status } : s)));
    loadForms();
  };

  const deleteSubmission = async (subId) => {
    if (!(await confirm({ title: 'Delete this message?', description: 'It will be deleted for good.', confirmLabel: 'Delete', destructive: true }))) return;
    const ok = await attempt(() => api.delete(`/submissions/${subId}`), 'Could not delete the message.');
    if (!ok) return;
    setSubmissions((prev) => prev.filter((s) => s._id !== subId));
    addToast('Message deleted', 'info');
    loadForms();
  };

  const handlePlaceOnPage = async (e) => {
    e.preventDefault();
    if (!selectedForm || !targetPageId) return;
    const ok = await attempt(() => api.post(`/forms/${selectedForm._id}/add-to-page`, { pageId: targetPageId }), 'Could not place the form on the page.');
    if (!ok) return;
    setShowPlaceModal(false);
    addToast(`"${selectedForm.name}" placed onto the page!`, 'success');
  };

  const downloadCsv = () => attempt(async () => {
    const res = await api.get(`/forms/${selectedForm._id}/export.csv`, { responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(selectedForm.name || 'form').replace(/[^a-z0-9]+/gi, '-')}-messages.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, 'Could not download the file.');

  if (!currentSite) return <div className="text-slate-500">Your website is not set up yet. Please contact the NKTT web administrator.</div>;

  const filteredSubs = submissions.filter((sub) => {
    if (statusFilter !== 'all' && sub.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const text = JSON.stringify(sub.data || {}).toLowerCase();
      if (!text.includes(q)) return false;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Forms &amp; Messages</h1>
          <p className="text-sm text-slate-500">
            Read visitor messages, configure email alerts, or create &amp; place new forms on any page.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canWriteForm && (
            <button
              type="button"
              onClick={() => setShowNewForm(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold"
            >
              <Plus className="w-4 h-4" />
              New Form
            </button>
          )}
          {selectedForm && canWriteForm && (
            <button
              type="button"
              onClick={() => setShowPlaceModal(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold"
            >
              <LayoutGrid className="w-4 h-4" />
              Place on Page
            </button>
          )}
          {selectedForm && canExport && (
            <button
              type="button"
              disabled={busy}
              onClick={downloadCsv}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              Download CSV
            </button>
          )}
        </div>
      </div>

      {loadError && <ErrorState message={loadError} onRetry={loadForms} />}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Forms List */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
          <div className="font-bold text-sm text-slate-800 mb-2">Website Forms ({forms.length})</div>
          {forms.length === 0 ? (
            <div className="text-sm text-slate-400 py-4 text-center">
              No forms yet. Click &quot;New Form&quot; to create one.
            </div>
          ) : (
            forms.map((f) => (
              <div
                key={f._id}
                onClick={() => setSelectedForm(f)}
                className={`group w-full text-left px-3 py-2.5 rounded-xl text-sm font-medium flex items-center justify-between cursor-pointer ${
                  selectedForm?._id === f._id ? 'bg-brand-50 text-brand-700' : 'hover:bg-slate-50 text-slate-700'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <MessageSquare className="w-4 h-4 shrink-0" />
                  <span className="truncate">{f.name}</span>
                </span>
                <div className="flex items-center gap-1.5">
                  {f.unreadCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-xs font-bold">
                      {f.unreadCount}
                    </span>
                  )}
                  <span className="text-xs text-slate-400">{f.totalCount ?? 0}</span>
                  {canWriteForm && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteForm(f);
                      }}
                      className="opacity-0 group-hover:opacity-100 p-1 rounded text-rose-500 hover:bg-rose-50"
                      title="Delete form"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Right: Messages + Settings */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 overflow-hidden">
          {!selectedForm ? (
            <div className="p-8 text-center text-sm text-slate-400">Select or create a form on the left.</div>
          ) : (
            <>
              <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex gap-1 bg-slate-100 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setActiveTab('messages')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                      activeTab === 'messages' ? 'bg-white shadow-sm text-slate-900' : 'text-slate-600'
                    }`}
                  >
                    Messages ({submissions.length})
                  </button>
                  {canWriteForm && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('settings')}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold ${
                        activeTab === 'settings' ? 'bg-white shadow-sm text-slate-900' : 'text-slate-600'
                      }`}
                    >
                      <Settings className="w-3.5 h-3.5" />
                      Form Settings
                    </button>
                  )}
                </div>

                {activeTab === 'messages' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                      <input
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search messages..."
                        className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                      />
                    </div>
                    <select
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white"
                    >
                      <option value="all">All</option>
                      <option value="new">New</option>
                      <option value="read">Read</option>
                      <option value="archived">Archived</option>
                    </select>
                  </div>
                )}
              </div>

              {activeTab === 'messages' ? (
                <div className="divide-y divide-slate-100">
                  {filteredSubs.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-400">No messages match this filter.</div>
                  ) : (
                    filteredSubs.map((sub) => (
                      <div key={sub._id} className="p-4 flex items-start justify-between gap-4">
                        <div className="space-y-1 text-sm min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold capitalize ${
                                sub.status === 'new'
                                  ? 'bg-amber-100 text-amber-800'
                                  : sub.status === 'archived'
                                    ? 'bg-slate-200 text-slate-600'
                                    : 'bg-emerald-50 text-emerald-700'
                              }`}
                            >
                              {sub.status}
                            </span>
                            <span className="text-xs text-slate-400">{new Date(sub.createdAt).toLocaleString()}</span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 pt-1">
                            {Object.entries(sub.data || {}).map(([k, v]) => (
                              <div key={k} className="text-xs break-words">
                                <span className="font-semibold text-slate-600">{k}:</span>{' '}
                                <span className="text-slate-900">{String(v)}</span>
                              </div>
                            ))}
                          </div>
                        </div>

                        {canUpdateSub && (
                          <div className="flex items-center gap-1 shrink-0">
                            {sub.status === 'new' && (
                              <button
                                onClick={() => updateSubStatus(sub._id, 'read')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 text-xs font-medium text-slate-700 hover:bg-slate-200"
                              >
                                <MailCheck className="w-3.5 h-3.5" />
                                Read
                              </button>
                            )}
                            {sub.status !== 'archived' && (
                              <button
                                onClick={() => updateSubStatus(sub._id, 'archived')}
                                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                                title="Archive"
                              >
                                <Archive className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              onClick={() => deleteSubmission(sub._id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                              title="Delete message"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              ) : (
                <form onSubmit={handleSaveSettings} className="p-5 space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Form Name</label>
                    <input
                      required
                      value={formSettings.name}
                      onChange={(e) => setFormSettings((s) => ({ ...s, name: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Thank-You Message (shown after visitor submits)
                    </label>
                    <input
                      value={formSettings.successMessage}
                      onChange={(e) => setFormSettings((s) => ({ ...s, successMessage: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Send Email Notifications To (optional, comma-separated)
                    </label>
                    <input
                      value={formSettings.emailToText}
                      onChange={(e) => setFormSettings((s) => ({ ...s, emailToText: e.target.value }))}
                      placeholder="admin@college.edu, office@college.edu"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Redirect to Page After Submit (optional)
                    </label>
                    <input
                      value={formSettings.redirectUrl}
                      onChange={(e) => setFormSettings((s) => ({ ...s, redirectUrl: e.target.value }))}
                      placeholder="/thank-you (leave blank to show Thank-You Message)"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={formSettings.honeypot}
                      onChange={(e) => setFormSettings((s) => ({ ...s, honeypot: e.target.checked }))}
                      className="rounded"
                    />
                    Enable invisible spam protection (honeypot)
                  </label>
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold"
                  >
                    <Save className="w-4 h-4" />
                    Save Form Settings
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      </div>

      {/* Create New Form Modal */}
      {showNewForm && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateForm} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Create a New Form</h3>
              <button type="button" onClick={() => setShowNewForm(false)} className="text-sm text-slate-500">
                Close
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Form Name</label>
              <input
                required
                value={newFormName}
                onChange={(e) => setNewFormName(e.target.value)}
                placeholder="e.g. Admission Inquiry Form"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Notification Email (optional)
              </label>
              <input
                value={newFormEmail}
                onChange={(e) => setNewFormEmail(e.target.value)}
                placeholder="admissions@college.edu"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold"
            >
              Create Form
            </button>
          </form>
        </div>
      )}

      {/* Place Form on a Page Modal */}
      {showPlaceModal && selectedForm && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handlePlaceOnPage} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Place &quot;{selectedForm.name}&quot; on a Page</h3>
              <button type="button" onClick={() => setShowPlaceModal(false)} className="text-sm text-slate-500">
                Close
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Choose Page</label>
              <select
                value={targetPageId}
                onChange={(e) => setTargetPageId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                {pages.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.title} ({p.path})
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold"
            >
              Add Form to Page
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
