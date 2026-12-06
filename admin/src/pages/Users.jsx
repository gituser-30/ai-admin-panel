import { useEffect, useState } from 'react';
import {
  UserPlus,
  Trash2,
  Search,
  Shield,
  Building2,
  Users as UsersIcon,
  Mail,
  Lock,
  User,
  CheckCircle2,
  Globe
} from 'lucide-react';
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
  admin: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  principal: 'bg-violet-50 text-violet-700 border-violet-200',
  hod: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  department_admin: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  reviewer: 'bg-amber-50 text-amber-700 border-amber-200',
  editor: 'bg-sky-50 text-sky-700 border-sky-200',
  department_editor: 'bg-cyan-50 text-cyan-700 border-cyan-200',
  faculty: 'bg-teal-50 text-teal-700 border-teal-200',
  viewer: 'bg-slate-100 text-slate-600 border-slate-200'
};

const AVATAR_GRADIENTS = [
  'from-indigo-500 to-violet-600',
  'from-sky-500 to-indigo-600',
  'from-emerald-500 to-teal-600',
  'from-violet-500 to-fuchsia-600',
  'from-amber-500 to-orange-600'
];

function getInitials(name = '') {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || '')
      .join('') || '?'
  );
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
    <div className="max-w-6xl space-y-6">
      {/* Studio Banner Header */}
      <div className="relative overflow-hidden bg-gradient-to-br from-indigo-950 via-slate-900 to-violet-950 rounded-3xl p-7 text-white shadow-lg flex flex-wrap items-center justify-between gap-6">
        <div className="absolute -right-14 -top-14 w-56 h-56 rounded-full bg-indigo-500/20 blur-3xl pointer-events-none" />
        <div className="absolute -left-14 -bottom-14 w-52 h-52 rounded-full bg-violet-500/20 blur-3xl pointer-events-none" />

        <div className="relative flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-white/10 backdrop-blur-sm border border-white/15 flex items-center justify-center text-indigo-200 shrink-0">
            <UsersIcon className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight bg-gradient-to-r from-white via-indigo-100 to-violet-200 bg-clip-text text-transparent">
              Team &amp; Access Management
            </h1>
            <p className="text-xs text-slate-300/90 mt-0.5">
              Assign roles, department permissions, and manage access across your college website.
            </p>
          </div>
        </div>

        <div className="relative flex items-center gap-3">
          <div className="px-4 py-2 rounded-2xl bg-white/10 backdrop-blur-sm border border-white/10 text-center">
            <div className="text-lg font-bold text-white leading-tight">{users.length}</div>
            <div className="text-[11px] text-indigo-200">Total Members</div>
          </div>
          {departments.length > 0 && (
            <div className="px-4 py-2 rounded-2xl bg-white/10 backdrop-blur-sm border border-white/10 text-center">
              <div className="text-lg font-bold text-white leading-tight">{departments.length}</div>
              <div className="text-[11px] text-indigo-200">Departments</div>
            </div>
          )}
        </div>
      </div>

      {/* Invite Form Card */}
      {canCreate && (
        <form
          onSubmit={handleAdd}
          autoComplete="off"
          className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <UserPlus className="w-4 h-4" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-slate-900">Invite a New Team Member</h2>
                <p className="text-xs text-slate-500">Create an account and assign its role &amp; department scope</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                Full Name
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Prof. Sharma"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  required
                  type="email"
                  autoComplete="new-email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@nktt.edu.in"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  required
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="8+ characters"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                Role
              </label>
              <div className="relative">
                <Shield className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                >
                  {ASSIGNABLE_ROLES.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 disabled:opacity-60 text-white font-semibold rounded-xl text-sm py-2.5 px-4 shadow-sm transition-all"
              >
                <UserPlus className="w-4 h-4" />
                {submitting ? 'Inviting...' : 'Invite Member'}
              </button>
            </div>
          </div>

          {showDepartmentSelect && (
            <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-slate-100">
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                <Building2 className="w-3.5 h-3.5 text-indigo-500" />
                Department Assignment:
              </label>
              <select
                value={primaryDepartmentId}
                onChange={(e) => setPrimaryDepartmentId(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white min-w-[260px] focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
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

      {/* Members Table Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Member Directory</h2>
            <p className="text-xs text-slate-500">Showing {filteredUsers.length} of {users.length} accounts</p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, or role..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3.5 px-6">Member</th>
                <th className="py-3.5 px-4">Email</th>
                <th className="py-3.5 px-4">Role</th>
                <th className="py-3.5 px-4">Scope / Department</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-6 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                    No team members match your search.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u, idx) => {
                  const badgeStyle =
                    ROLE_BADGE_STYLES[u.role] || 'bg-slate-100 text-slate-700 border-slate-200';
                  const avatarGradient = AVATAR_GRADIENTS[idx % AVATAR_GRADIENTS.length];
                  const isSelf = u._id === user?._id;
                  const deptLabel = u.primaryDepartmentId && deptNameById.get(u.primaryDepartmentId);
                  const isActive = u.active !== false;

                  return (
                    <tr key={u._id} className="hover:bg-indigo-50/30 transition-colors">
                      <td className="py-3.5 px-6">
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-9 h-9 rounded-full bg-gradient-to-br ${avatarGradient} text-white font-bold text-xs flex items-center justify-center shrink-0 shadow-sm`}
                          >
                            {getInitials(u.name)}
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-900">{u.name}</span>
                            {isSelf && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-600 border border-indigo-100">
                                You
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-slate-600 text-xs font-medium">{u.email}</td>

                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-full border text-xs font-semibold ${badgeStyle}`}
                        >
                          {ROLE_LABELS[u.role] || u.role}
                        </span>
                      </td>

                      <td className="py-3.5 px-4">
                        {deptLabel ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100 text-xs font-medium">
                            <Building2 className="w-3 h-3" />
                            {deptLabel}
                          </span>
                        ) : isDepartmentScopedRole(u.role) ? (
                          <span className="text-xs text-slate-400 italic">No department set</span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                            <Globe className="w-3.5 h-3.5 text-slate-400" />
                            Global / Site-wide
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                            isActive
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          {isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>

                      <td className="py-3.5 px-6 text-right">
                        {canDelete && !isSelf && (u.role !== 'superadmin' || user?.role === 'superadmin') ? (
                          <button
                            onClick={() => handleDelete(u)}
                            title="Delete team member"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete
                          </button>
                        ) : (
                          <span className="text-xs text-slate-300">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
