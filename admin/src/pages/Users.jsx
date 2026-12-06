import { useEffect, useState } from 'react';
import { UserPlus, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import { useAuthStore, useSiteStore } from '../store/authStore';
import { useToastStore } from '../components/ui/Toast';
import {
  ASSIGNABLE_ROLES,
  hasPermission,
  isDepartmentScopedRole,
  ROLE_LABELS
} from '../utils/permissions';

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

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Team Members</h1>
        <p className="text-sm text-slate-500">
          Invite editors, department contributors, reviewers, or admins.
        </p>
      </div>

      {canCreate && (
        <form onSubmit={handleAdd} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Full Name"
              className="px-3 py-2 rounded-xl border text-sm"
            />
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email"
              className="px-3 py-2 rounded-xl border text-sm"
            />
            <input
              required
              type="password"
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password (8+ chars)"
              className="px-3 py-2 rounded-xl border text-sm"
            />
            <select
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="px-3 py-2 rounded-xl border text-sm bg-white"
            >
              {ASSIGNABLE_ROLES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 bg-brand-600 text-white font-semibold rounded-xl text-sm py-2"
            >
              <UserPlus className="w-4 h-4" /> Invite
            </button>
          </div>

          {showDepartmentSelect && (
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <label className="text-xs font-semibold text-slate-600">Department Scope:</label>
              <select
                value={primaryDepartmentId}
                onChange={(e) => setPrimaryDepartmentId(e.target.value)}
                className="px-3 py-2 rounded-xl border text-sm bg-white min-w-[240px]"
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

      <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
        {users.map((u) => (
          <div key={u._id} className="p-4 flex items-center justify-between gap-4">
            <div>
              <div className="font-semibold text-sm text-slate-900">{u.name}</div>
              <div className="text-xs text-slate-500">{u.email}</div>
            </div>
            <div className="flex items-center gap-2">
              {u.primaryDepartmentId && deptNameById.get(u.primaryDepartmentId) && (
                <span className="px-2.5 py-1 rounded-full bg-brand-50 text-brand-700 text-xs font-medium">
                  {deptNameById.get(u.primaryDepartmentId)}
                </span>
              )}
              <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold">
                {ROLE_LABELS[u.role] || u.role}
              </span>
              {canDelete && u._id !== user?._id && (u.role !== 'superadmin' || user?.role === 'superadmin') && (
                <button
                  onClick={() => handleDelete(u)}
                  title="Delete team member"
                  className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
