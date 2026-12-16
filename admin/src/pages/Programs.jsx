import { useEffect, useState } from 'react';
import {
  GraduationCap,
  Plus,
  Search,
  Edit3,
  Trash2,
  ExternalLink,
  RefreshCw,
  FileUp,
  Star,
  CheckCircle2,
  EyeOff,
  X
} from 'lucide-react';
import { api } from '../api/client';
import { useSiteStore, useAuthStore } from '../store/authStore';
import { useToastStore } from '../components/ui/Toast';
import { hasPermission } from '../utils/permissions';
import { useConfirm } from '@/components/common/confirm';
import { ErrorState } from '@/components/common/ErrorState';
import { errorText } from '@/components/content/helpers';

const LEVELS = [
  'Undergraduate (UG)',
  'Postgraduate (PG)',
  'Junior College',
  'Diploma / Certificate',
  'Ph.D. / Research'
];

const EMPTY_FORM = {
  name: '',
  shortName: '',
  level: 'Undergraduate (UG)',
  stream: 'Commerce',
  duration: '3 Years',
  intake: '',
  eligibility: '',
  fees: '',
  description: '',
  highlightsText: '',
  targetUrl: '',
  syllabusUrl: '',
  imageUrl: '',
  featured: false,
  status: 'published'
};

export function Programs() {
  const { currentSite } = useSiteStore();
  const { user } = useAuthStore();
  const addToast = useToastStore((s) => s.addToast);
  const confirm = useConfirm();
  const [loadError, setLoadError] = useState('');

  const canCreate = hasPermission(user, 'collections:create');
  const canUpdate = hasPermission(user, 'collections:update');
  const canDelete = hasPermission(user, 'collections:delete');

  const [programs, setPrograms] = useState([]);
  const [pages, setPages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState('all');

  const [showModal, setShowModal] = useState(false);
  const [editingProgram, setEditingProgram] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [uploadingPdf, setUploadingPdf] = useState(false);

  const loadData = async () => {
    if (!currentSite?._id) return;
    setLoading(true);
    setLoadError('');
    try {
      const [progRes, pagesRes] = await Promise.all([
        api.get(`/sites/${currentSite._id}/programs`),
        api.get(`/sites/${currentSite._id}/pages`).catch(() => ({ data: { pages: [] } }))
      ]);
      setPrograms(progRes.data.programs || []);
      setPages(pagesRes.data.pages || []);
    } catch (err) {
      setLoadError(errorText(err, 'We could not load the programs.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [currentSite?._id]);

  const handleSyncFromPages = async () => {
    if (!currentSite?._id) return;
    setSyncing(true);
    try {
      const { data } = await api.post(`/sites/${currentSite._id}/programs/sync-from-pages`);
      addToast(`Imported ${data.imported} program(s) from existing pages`, 'success');
      loadData();
    } catch (err) {
      addToast(errorText(err, 'Could not import programs'), 'error');
    } finally {
      setSyncing(false);
    }
  };

  const openCreateModal = () => {
    setEditingProgram(null);
    setForm(EMPTY_FORM);
    setShowModal(true);
  };

  const openEditModal = (p) => {
    setEditingProgram(p);
    setForm({
      name: p.name || '',
      shortName: p.shortName || '',
      level: p.level || 'Undergraduate (UG)',
      stream: p.stream || 'Commerce',
      duration: p.duration || '',
      intake: p.intake || '',
      eligibility: p.eligibility || '',
      fees: p.fees || '',
      description: p.description || '',
      highlightsText: (p.highlights || []).join('\n'),
      targetUrl: p.targetUrl || '',
      syllabusUrl: p.syllabusUrl || '',
      imageUrl: p.imageUrl || '',
      featured: Boolean(p.featured),
      status: p.status || 'published'
    });
    setShowModal(true);
  };

  const handleUploadSyllabus = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !currentSite?._id) return;
    setUploadingPdf(true);
    const fd = new FormData();
    fd.append('file', file);
    try {
      const { data } = await api.post(`/sites/${currentSite._id}/media`, fd);
      setForm((prev) => ({ ...prev, syllabusUrl: data.media.url }));
      addToast('Syllabus file uploaded!', 'success');
    } catch (err) {
      addToast(errorText(err, 'Upload failed'), 'error');
    } finally {
      setUploadingPdf(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      addToast('Program name is required', 'error');
      return;
    }
    setSaving(true);
    const payload = {
      name: form.name.trim(),
      shortName: form.shortName.trim(),
      level: form.level,
      stream: form.stream.trim() || 'Commerce',
      duration: form.duration.trim(),
      intake: form.intake.trim(),
      eligibility: form.eligibility.trim(),
      fees: form.fees.trim(),
      description: form.description.trim(),
      highlights: form.highlightsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      targetUrl: form.targetUrl.trim(),
      syllabusUrl: form.syllabusUrl.trim(),
      imageUrl: form.imageUrl.trim(),
      featured: form.featured,
      status: form.status
    };

    try {
      if (editingProgram) {
        await api.patch(`/programs/${editingProgram._id}`, payload);
        addToast('Program updated!', 'success');
      } else {
        await api.post(`/sites/${currentSite._id}/programs`, payload);
        addToast('Program added and searchable on the website!', 'success');
      }
      setShowModal(false);
      loadData();
    } catch (err) {
      addToast(errorText(err, 'Could not save program'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (p) => {
    const nextStatus = p.status === 'published' ? 'draft' : 'published';
    try {
      await api.patch(`/programs/${p._id}`, { status: nextStatus });
      setPrograms((prev) => prev.map((x) => (x._id === p._id ? { ...x, status: nextStatus } : x)));
      addToast(nextStatus === 'published' ? 'Program is now live' : 'Program set to draft', 'success');
    } catch (err) {
      addToast(errorText(err, 'Could not update status'), 'error');
    }
  };

  const handleDelete = async (p) => {
    if (!(await confirm({ title: 'Delete this program?', description: `"${p.name}" will be removed from the website's program search.`, confirmLabel: 'Delete program', destructive: true }))) return;
    try {
      await api.delete(`/programs/${p._id}`);
      setPrograms((prev) => prev.filter((x) => x._id !== p._id));
      addToast('Program deleted', 'success');
    } catch (err) {
      addToast(errorText(err, 'Could not delete program'), 'error');
    }
  };

  const filtered = programs.filter((p) => {
    if (levelFilter !== 'all' && p.level !== levelFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      p.name.toLowerCase().includes(q) ||
      (p.shortName || '').toLowerCase().includes(q) ||
      (p.stream || '').toLowerCase().includes(q)
    );
  });

  const publishedCount = programs.filter((p) => p.status === 'published').length;
  const ugCount = programs.filter((p) => p.level === 'Undergraduate (UG)').length;
  const pgCount = programs.filter((p) => p.level === 'Postgraduate (PG)').length;

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <GraduationCap className="w-7 h-7 text-[#17365D]" />
            Academic Programs
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Add and manage college courses. Everything published here powers the website&apos;s Program Search bar.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {canCreate && (
            <>
              {user?.role === 'superadmin' && (
              <button
                type="button"
                disabled={syncing}
                onClick={handleSyncFromPages}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
                {syncing ? 'Importing...' : 'Import from Existing Pages'}
              </button>
              )}
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#17365D] hover:bg-[#1e4677] text-white text-xs font-semibold shadow-sm"
              >
                <Plus className="w-4 h-4" />
                Add Program
              </button>
            </>
          )}
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500">Total Programs</div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{programs.length}</div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500">Live &amp; Searchable</div>
          <div className="text-2xl font-bold text-emerald-600 mt-1">{publishedCount}</div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500">Undergraduate (UG)</div>
          <div className="text-2xl font-bold text-[#17365D] mt-1">{ugCount}</div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500">Postgraduate (PG)</div>
          <div className="text-2xl font-bold text-amber-600 mt-1">{pgCount}</div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 bg-white p-4 rounded-2xl border border-slate-200">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search programs by name, short code, or stream..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
        </div>
        <select
          value={levelFilter}
          onChange={(e) => setLevelFilter(e.target.value)}
          aria-label="Filter by program level"
          className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
        >
          <option value="all">All Levels</option>
          {LEVELS.map((lvl) => (
            <option key={lvl} value={lvl}>
              {lvl}
            </option>
          ))}
        </select>
      </div>

      {/* Programs List */}
      {loadError && <ErrorState message={loadError} onRetry={loadData} />}
      {loading ? (
        <div className="bg-white p-10 rounded-2xl border border-slate-200 text-center text-sm text-slate-500">
          Loading programs...
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center space-y-3">
          <GraduationCap className="w-10 h-10 text-slate-300 mx-auto" />
          <div className="text-base font-semibold text-slate-800">No programs added yet</div>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Click <strong>Add Program</strong> to create a new course.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((p) => (
            <div
              key={p._id}
              className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between gap-4 hover:shadow-md transition-shadow"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700">
                      {p.level}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-700">
                      {p.stream}
                    </span>
                    {p.featured && (
                      <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700">
                        <Star className="w-3 h-3 fill-amber-500 text-amber-500" /> Featured
                      </span>
                    )}
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                      p.status === 'published'
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {p.status === 'published' ? 'Live' : 'Draft'}
                  </span>
                </div>

                <div>
                  <h3 className="text-base font-bold text-slate-900 leading-snug">{p.name}</h3>
                  {p.shortName && p.shortName !== p.name && (
                    <div className="text-xs text-slate-500 mt-0.5">Code: {p.shortName}</div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 pt-1">
                  <div>
                    <span className="text-slate-400">Duration:</span>{' '}
                    <strong>{p.duration || '—'}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400">Intake:</span>{' '}
                    <strong>{p.intake || '—'}</strong>
                  </div>
                </div>

                {p.description && (
                  <p className="text-xs text-slate-500 line-clamp-2">{p.description}</p>
                )}
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <a
                    href={`/sites/${currentSite?.domain}${p.targetUrl || `/programs/${p.slug}`}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> View Page
                  </a>
                  {p.syllabusUrl && (
                    <a
                      href={
                        p.syllabusUrl.startsWith('http') || p.syllabusUrl.startsWith('/assets/')
                          ? p.syllabusUrl
                          : `/sites/${currentSite?.domain}${p.syllabusUrl}`
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Syllabus
                    </a>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  {canUpdate && (
                    <>
                      <button
                        type="button"
                        onClick={() => toggleStatus(p)}
                        title={p.status === 'published' ? 'Set as Draft' : 'Publish Live'}
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                      >
                        {p.status === 'published' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <EyeOff className="w-4 h-4 text-slate-400" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(p)}
                        title="Edit Program"
                        className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => handleDelete(p)}
                      title="Delete Program"
                      className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add / Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-xl">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                {editingProgram ? 'Edit Program' : 'Add New Program'}
              </h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Program Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g. B.Sc. in Information Technology"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Short Code
                  </label>
                  <input
                    type="text"
                    value={form.shortName}
                    onChange={(e) => setForm({ ...form, shortName: e.target.value })}
                    placeholder="e.g. B.Sc. IT"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Level</label>
                  <select
                    value={form.level}
                    onChange={(e) => setForm({ ...form, level: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    {LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Stream / Faculty
                  </label>
                  <input
                    type="text"
                    value={form.stream}
                    onChange={(e) => setForm({ ...form, stream: e.target.value })}
                    placeholder="e.g. Commerce, Science & IT, Arts"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Duration</label>
                  <input
                    type="text"
                    value={form.duration}
                    onChange={(e) => setForm({ ...form, duration: e.target.value })}
                    placeholder="e.g. 3 Years (6 Sem)"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Intake Capacity
                  </label>
                  <input
                    type="text"
                    value={form.intake}
                    onChange={(e) => setForm({ ...form, intake: e.target.value })}
                    placeholder="e.g. 60 Seats"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Fees</label>
                  <input
                    type="text"
                    value={form.fees}
                    onChange={(e) => setForm({ ...form, fees: e.target.value })}
                    placeholder="e.g. As per Univ. norms"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Eligibility Criteria
                </label>
                <input
                  type="text"
                  value={form.eligibility}
                  onChange={(e) => setForm({ ...form, eligibility: e.target.value })}
                  placeholder="e.g. 10+2 / HSC passed with minimum 45% aggregate"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Program Description
                </label>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Overview, career scope, and key subjects..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Key Highlights (one per line)
                </label>
                <textarea
                  rows={3}
                  value={form.highlightsText}
                  onChange={(e) => setForm({ ...form, highlightsText: e.target.value })}
                  placeholder="Industry-aligned curriculum&#10;Dedicated computer labs&#10;Placement assistance"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Program Page Link (leave blank to auto-create)
                  </label>
                  <select
                    value={pages.some((pg) => pg.path === form.targetUrl) ? form.targetUrl : '__auto__'}
                    onChange={(e) =>
                      setForm({ ...form, targetUrl: e.target.value === '__auto__' ? '' : e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white mb-1.5"
                  >
                    <option value="__auto__">Auto-generate Program Page (/programs/...)</option>
                    {pages.map((pg) => (
                      <option key={pg._id} value={pg.path}>
                        {pg.title} ({pg.path})
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={form.targetUrl}
                    onChange={(e) => setForm({ ...form, targetUrl: e.target.value })}
                    placeholder="Optional custom path, e.g. /programme/bscit/..."
                    className="w-full px-3 py-1.5 rounded-xl border border-slate-300 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Syllabus PDF
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={form.syllabusUrl}
                      onChange={(e) => setForm({ ...form, syllabusUrl: e.target.value })}
                      placeholder="https://... or upload PDF"
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                    <label className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-medium cursor-pointer">
                      <FileUp className="w-3.5 h-3.5" />
                      {uploadingPdf ? '...' : 'Upload'}
                      <input type="file" accept=".pdf,.doc,.docx" onChange={handleUploadSyllabus} className="hidden" />
                    </label>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-200">
                <div className="flex items-center gap-4">
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={form.featured}
                      onChange={(e) => setForm({ ...form, featured: e.target.checked })}
                    />
                    Featured Program
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                  >
                    <option value="published">Published (Live)</option>
                    <option value="draft">Draft (Hidden)</option>
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowModal(false)}
                    className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2 rounded-xl bg-[#17365D] hover:bg-[#1e4677] text-white text-xs font-semibold disabled:opacity-50"
                  >
                    {saving ? 'Saving...' : editingProgram ? 'Save Changes' : 'Create Program'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
