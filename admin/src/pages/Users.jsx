import { useEffect, useState } from 'react';
import { UserPlus, Trash2, Search, Shield, Building2, Users as UsersIcon, Mail, Lock, User } from 'lucide-react';
import { api } from '../api/client';
import { useAuthStore, useSiteStore } from '../store/authStore';
import { useToastStore } from '../components/ui/Toast';
import {
  ASSIGNABLE_ROLES,
  hasPermission,
  isDepartmentScopedRole,
  ROLE_LABELS
} from '../utils/permissions';

const ROLE_BADGE_STYLES = {
  superadmin: 'bg-purple-50 text-purple-700 border-purple-200',
  admin: 'bg-brand-50 text-brand-700 border-brand-200',
  principal: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  hod: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  department_admin: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  reviewer: 'bg-amber-50 text-amber-700 border-amber-200',
  editor: 'bg-sky-50 text-sky-700 border-sky-200',
  department_editor: 'bg-sky-50 text-sky-700 border-sky-200',
  faculty: 'bg-teal-50 text-teal-700 border-teal-200',
  viewer: 'bg-slate-100 text-slate-600 border-slate-200'
};

function getInitials(name = '') {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || '?';
}

export function Users() {
  const { user } = useAuthStore();
  const { currentSite } = useSiteStore();
  const [users, setUsers] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('editor');
  const [primaryDepartmentId, setPrimaryDepartmentId] = useState('');
  const [search, setSearch] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const addToast = useToastStore((s) => s.addToast);

  const canCreate = hasPermission(user, 'users:create');
  const canDelete = hasPermission(user, 'users:update');
  const showDepartmentSelect = isDepartmentScopedRole(role);

  const load = async () => {
    const [usersRes, deptRes] = await Promise.all([
      api.get('/users'),
      api.get('/departments').catch(() => ({ data: { departments: [] } }))
    ]);
    setUsers(usersRes.data.users || []);
    setDepartments(deptRes.data.departments || []);
  };

  useEffect(() => {
    load();
  }, []);

  const deptNameById = new Map(departments.map((d) => [d._id, `${d.name} (${d.code})`]));

  const handleAdd = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = {
        name,
        email,
        password,
        role,
        ...(currentSite?._id ? { siteIds: [currentSite._id] } : {})
      };
      if (showDepartmentSelect && primaryDepartmentId) {
        payload.primaryDepartmentId = primaryDepartmentId;
        payload.departmentIds = [primaryDepartmentId];
      }
      await api.post('/users', payload);
      setName('');
      setEmail('');
      setPassword('');
      setPrimaryDepartmentId('');
      addToast('Team member added!', 'success');
      load();
    } catch (err) {
      addToast(err.response?.data?.error?.message || 'Could not add team member', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (u) => {
    if (!window.confirm(`Delete team member "${u.name}" (${u.email})?`)) return;
    try {
      await api.delete(`/users/${u._id}`);
      addToast('Team member deleted', 'info');
      load();
    } catch (err) {
      addToast(err.response?.data?.error?.message || 'Could not delete team member', 'error');
    }
  };

  const filteredUsers = users.filter((u) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      u.name?.toLowerCase().includes(q) ||
      u.email?.toLowerCase().includes(q) ||
      (ROLE_LABELS[u.role] || u.role || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="max-w-5xl space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-brand-50 text-brand-600 flex items-center justify-center border border-brand-100">
            <UsersIcon className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl font-bold text-slate-900">Team Members</h1>
              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold">
                {users.length}
              </span>
            </div>
            <p className="text-sm text-slate-500">
              Invite editors, department contributors, reviewers, or admins.
            </p>
          </div>
        </div>
      </div>

      {/* Invite Card */}
      {canCreate && (
        <form
          onSubmit={handleAdd}
          autoComplete="off"
          className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <UserPlus className="w-4 h-4 text-brand-600" />
            Invite a New Member
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Full Name"
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
              />
            </div>

            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                required
                type="email"
                autoComplete="new-email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email address"
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
              />
            </div>

            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                required
                type="password"
                autoComplete="new-password"
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password (8+ chars)"
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
              />
            </div>

            <div className="relative">
              <Shield className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
              >
                {ASSIGNABLE_ROLES.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white font-semibold rounded-xl text-sm py-2.5 px-4 shadow-sm transition-colors"
            >
              <UserPlus className="w-4 h-4" />
              {submitting ? 'Inviting...' : 'Invite'}
            </button>
          </div>

          {showDepartmentSelect && (
            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                <Building2 className="w-3.5 h-3.5 text-slate-400" />
                Department Scope:
              </label>
              <select
                value={primaryDepartmentId}
                onChange={(e) => setPrimaryDepartmentId(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white min-w-[260px] focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
              >
                <option value="">Select department (optional)</option>
                {departments.map((d) => (
                  <option key={d._id} value={d._id}>
                    {d.name} ({d.code})
                  </option>
                ))}
              </select>
            </div>
          )}
        </form>
      )}

      {/* Members Directory */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50/60">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Active Accounts ({filteredUsers.length})
          </span>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, or role..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
            />
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {filteredUsers.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No team members match your search.
            </div>
          ) : (
            filteredUsers.map((u) => {
              const badgeStyle = ROLE_BADGE_STYLES[u.role] || 'bg-slate-100 text-slate-700 border-slate-200';
              const isSelf = u._id === user?._id;
              return (
                <div
                  key={u._id}
                  className="px-5 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-full bg-gradient-to-br from-brand-500 to-indigo-600 text-white font-semibold text-xs flex items-center justify-center shrink-0 shadow-sm">
                      {getInitials(u.name)}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-slate-900 truncate">{u.name}</span>
                        {isSelf && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-500">
                            You
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 truncate">{u.email}</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {u.primaryDepartmentId && deptNameById.get(u.primaryDepartmentId) && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-brand-50 text-brand-700 border border-brand-100 text-xs font-medium">
                        <Building2 className="w-3 h-3" />
                        {deptNameById.get(u.primaryDepartmentId)}
                      </span>
                    )}
                    <span className={`px-2.5 py-1 rounded-full border text-xs font-semibold ${badgeStyle}`}>
                      {ROLE_LABELS[u.role] || u.role}
                    </span>
                    {canDelete && !isSelf && (u.role !== 'superadmin' || user?.role === 'superadmin') && (
                      <button
                        onClick={() => handleDelete(u)}
                        title="Delete team member"
                        className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
