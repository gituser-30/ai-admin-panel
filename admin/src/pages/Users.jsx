import { useCallback, useEffect, useMemo, useState } from 'react';
import { UserPlus, Search, MoreHorizontal, Users as UsersIcon } from 'lucide-react';
import { api } from '@/api/client';
import { getErrorMessage } from '@/lib/api';
import { useAuthStore, useSiteStore } from '@/store/authStore';
import { addToast } from '@/components/ui/Toast';
import { hasPermission, isDepartmentScopedRole, ROLE_LABELS } from '@/utils/permissions';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useConfirm } from '@/components/common/confirm';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { LoadingState } from '@/components/common/LoadingState';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { UserFormDialog } from '@/components/settings/UserFormDialog';
import { TemporaryPasswordDialog } from '@/components/settings/TemporaryPasswordDialog';

export function Users() {
  useDocumentTitle('Team members');
  const { user } = useAuthStore();
  const { currentSite } = useSiteStore();
  const confirm = useConfirm();
  const [users, setUsers] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [deptError, setDeptError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [form, setForm] = useState({ open: false, user: null });
  const [temp, setTemp] = useState(null);

  const canCreate = hasPermission(user, 'users:create');
  const canManage = hasPermission(user, 'users:update');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [usersRes, deptRes] = await Promise.all([
        api.get('/users'),
        api.get('/departments').then((r) => ({ ok: true, r })).catch(() => ({ ok: false }))
      ]);
      setUsers(usersRes.data.users || []);
      setDepartments(deptRes.ok ? deptRes.r.data.departments || [] : []);
      setDeptError(!deptRes.ok);
    } catch (err) {
      setError(getErrorMessage(err, 'We could not load the team list.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const deptName = useMemo(() => new Map(departments.map((d) => [d._id, d.name])), [departments]);

  const filtered = users.filter((u) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return [u.name, u.email, ROLE_LABELS[u.role] || u.role].some((v) => (v || '').toLowerCase().includes(q));
  });

  const canTouch = (u) => canManage && u._id !== user?._id && (u.role !== 'superadmin' || user?.role === 'superadmin');

  const toggleActive = async (u) => {
    const turnOff = u.active !== false;
    if (turnOff) {
      const ok = await confirm({
        title: `Stop ${u.name} from signing in?`,
        description: 'They are signed out straight away. Their pages and history stay. You can turn this back on later.',
        confirmLabel: 'Deactivate',
        destructive: true
      });
      if (!ok) return;
    }
    try {
      await api.patch(`/users/${u._id}`, { active: !turnOff });
      addToast(turnOff ? `${u.name} can no longer sign in.` : `${u.name} can sign in again.`, 'success');
      load();
    } catch (err) {
      addToast(getErrorMessage(err, 'Could not change this account.'), 'error');
    }
  };

  const resetPassword = async (u) => {
    const ok = await confirm({
      title: `Set a temporary password for ${u.name}?`,
      description: 'Their old password stops working and they are signed out. You will see the new password once, to pass on to them.',
      confirmLabel: 'Set temporary password'
    });
    if (!ok) return;
    try {
      const { data } = await api.post(`/users/${u._id}/temporary-password`);
      setTemp({ name: u.name, password: data.temporaryPassword });
    } catch (err) {
      addToast(getErrorMessage(err, 'Could not reset the password.'), 'error');
    }
  };

  const remove = async (u) => {
    const ok = await confirm({
      title: `Delete ${u.name}?`,
      description: 'This removes the account for good and cannot be undone. To keep their history, deactivate them instead.',
      confirmLabel: 'Delete account',
      destructive: true
    });
    if (!ok) return;
    try {
      await api.delete(`/users/${u._id}`);
      addToast('Team member deleted.', 'success');
      load();
    } catch (err) {
      addToast(getErrorMessage(err, 'Could not delete this account.'), 'error');
    }
  };

  const deptLabel = (u) => {
    if (!isDepartmentScopedRole(u.role)) return 'Whole website';
    const id = u.primaryDepartmentId || u.departmentIds?.[0];
    return id ? deptName.get(id) || 'Department' : 'No department (sees nothing)';
  };

  const Actions = ({ u }) => (
    <div className="flex items-center justify-end gap-1">
      {canTouch(u) || (canManage && u._id === user?._id) ? (
        <Button variant="outline" size="sm" onClick={() => setForm({ open: true, user: u })}>
          Edit
        </Button>
      ) : null}
      {canTouch(u) && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label={`More actions for ${u.name}`}>
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => resetPassword(u)}>Set temporary password</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => toggleActive(u)}>{u.active !== false ? 'Deactivate' : 'Activate'}</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="text-destructive" onSelect={() => remove(u)}>
              Delete account
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );

  return (
    <div className="max-w-6xl space-y-6">
      <PageHeader
        title="Team members"
        description="Who can sign in to change the college website, and what each person can do."
        actions={
          canCreate && (
            <Button onClick={() => setForm({ open: true, user: null })}>
              <UserPlus /> Add team member
            </Button>
          )
        }
      />

      {loading ? (
        <LoadingState label="Loading team members" />
      ) : error ? (
        <ErrorState title="We could not load the team" message={error} onRetry={load} />
      ) : users.length === 0 ? (
        <EmptyState icon={UsersIcon} title="No team members yet" description="Add the people who will update the website." />
      ) : (
        <div className="space-y-3">
          {deptError && (
            <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              The department list could not be loaded, so department names are hidden.{' '}
              <button className="font-semibold underline" onClick={load}>
                Try again
              </button>
            </p>
          )}
          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <Input aria-label="Search team members" className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, email or role" />
          </div>
          {filtered.length === 0 ? (
            <EmptyState title="No one matches your search" description="Try a different name or email." />
          ) : (
            <>
              <div className="hidden rounded-2xl border bg-card md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Role</TableHead>
                      <TableHead>Department</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filtered.map((u) => (
                      <TableRow key={u._id}>
                        <TableCell>
                          <div className="font-semibold">
                            {u.name} {u._id === user?._id && <Badge variant="secondary">You</Badge>}
                          </div>
                          <div className="text-xs text-muted-foreground">{u.email}</div>
                        </TableCell>
                        <TableCell>{ROLE_LABELS[u.role] || u.role}</TableCell>
                        <TableCell>{deptLabel(u)}</TableCell>
                        <TableCell>
                          <Badge variant={u.active !== false ? 'success' : 'destructive'}>{u.active !== false ? 'Active' : 'Cannot sign in'}</Badge>
                        </TableCell>
                        <TableCell>
                          <Actions u={u} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <ul className="space-y-3 md:hidden">
                {filtered.map((u) => (
                  <li key={u._id} className="space-y-2 rounded-2xl border bg-card p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold">
                          {u.name} {u._id === user?._id && <Badge variant="secondary">You</Badge>}
                        </div>
                        <div className="break-all text-xs text-muted-foreground">{u.email}</div>
                      </div>
                      <Badge variant={u.active !== false ? 'success' : 'destructive'}>{u.active !== false ? 'Active' : 'Inactive'}</Badge>
                    </div>
                    <div className="text-sm">
                      {ROLE_LABELS[u.role] || u.role} · {deptLabel(u)}
                    </div>
                    <Actions u={u} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}

      <UserFormDialog
        open={form.open}
        onOpenChange={(v) => setForm((f) => ({ ...f, open: v }))}
        user={form.user}
        isSelf={form.user?._id === user?._id}
        departments={departments}
        deptError={deptError}
        siteId={currentSite?._id}
        onSaved={load}
      />
      <TemporaryPasswordDialog name={temp?.name} password={temp?.password} onClose={() => setTemp(null)} />
    </div>
  );
}
