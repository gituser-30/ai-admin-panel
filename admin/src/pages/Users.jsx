import { useEffect, useState } from 'react';
import { UserPlus } from 'lucide-react';
import { api } from '../api/client';
import { useToastStore } from '../components/ui/Toast';

export function Users() {
  const [users, setUsers] = useState([]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('editor');
  const addToast = useToastStore((s) => s.addToast);

  const load = async () => {
    const { data } = await api.get('/users');
    setUsers(data.users || []);
  };

  useEffect(() => {
    load();
  }, []);

  const handleAdd = async (e) => {
    e.preventDefault();
    try {
      await api.post('/users', { name, email, password, role });
      setName('');
      setEmail('');
      setPassword('');
      addToast('Team member added!', 'success');
      load();
    } catch (err) {
      addToast(err.response?.data?.error?.message || 'Could not add team member', 'error');
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Team Members</h1>
        <p className="text-sm text-slate-500">Invite editors to update text and pictures, or admins to manage the site.</p>
      </div>

      <form onSubmit={handleAdd} className="bg-white rounded-2xl border border-slate-200 p-5 grid grid-cols-1 md:grid-cols-5 gap-3">
        <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Full Name" className="px-3 py-2 rounded-xl border text-sm" />
        <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className="px-3 py-2 rounded-xl border text-sm" />
        <input required type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password (8+ chars)" className="px-3 py-2 rounded-xl border text-sm" />
        <select value={role} onChange={(e) => setRole(e.target.value)} className="px-3 py-2 rounded-xl border text-sm bg-white">
          <option value="editor">Editor (text & pictures)</option>
          <option value="admin">Admin (full manager)</option>
        </select>
        <button type="submit" className="inline-flex items-center justify-center gap-1.5 bg-brand-600 text-white font-semibold rounded-xl text-sm py-2">
          <UserPlus className="w-4 h-4" /> Invite
        </button>
      </form>

      <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
        {users.map((u) => (
          <div key={u._id} className="p-4 flex items-center justify-between">
            <div>
              <div className="font-semibold text-sm text-slate-900">{u.name}</div>
              <div className="text-xs text-slate-500">{u.email}</div>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold capitalize">
              {u.role}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
