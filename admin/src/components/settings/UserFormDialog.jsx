import { useEffect, useState } from 'react';
import { api } from '@/api/client';
import { getErrorMessage } from '@/lib/api';
import { addToast } from '@/components/ui/Toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ASSIGNABLE_ROLES, isDepartmentScopedRole } from '@/utils/permissions';
import { Field } from './Field';

// Create (user = null) or edit a team member.
export function UserFormDialog({ open, onOpenChange, user, isSelf, departments, deptError, siteId, onSaved }) {
  const editing = Boolean(user);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('editor');
  const [dept, setDept] = useState('');
  const [active, setActive] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(user?.name || '');
    setEmail(user?.email || '');
    setPassword('');
    setRole(user?.role || 'editor');
    setDept(user?.primaryDepartmentId || user?.departmentIds?.[0] || '');
    setActive(user ? user.active !== false : true);
    setError('');
  }, [open, user]);

  const needsDept = isDepartmentScopedRole(role);
  const roles = ASSIGNABLE_ROLES.some((r) => r.value === role) ? ASSIGNABLE_ROLES : [{ value: role, label: role }, ...ASSIGNABLE_ROLES];

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (needsDept && !dept) return setError('Choose a department. People in this role only see their own department.');
    const scope = needsDept ? { primaryDepartmentId: dept, departmentIds: [dept] } : { primaryDepartmentId: null, departmentIds: [] };
    setBusy(true);
    try {
      if (editing) {
        const body = { name };
        if (!isSelf) {
          body.role = role;
          body.active = active;
          Object.assign(body, scope);
        }
        await api.patch(`/users/${user._id}`, body);
        addToast('Changes saved.', 'success');
      } else {
        await api.post('/users', { name, email, password, role, ...scope, ...(siteId ? { siteIds: [siteId] } : {}) });
        addToast('Team member added.', 'success');
      }
      onOpenChange(false);
      onSaved?.();
    } catch (err) {
      setError(getErrorMessage(err, 'Could not save. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <form onSubmit={submit} autoComplete="off" className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit team member' : 'Add a team member'}</DialogTitle>
            <DialogDescription>
              {editing ? 'Change the name, role, department or whether they can sign in.' : 'Create an account and choose what this person can do.'}
            </DialogDescription>
          </DialogHeader>
          <Field id="uf-name" label="Full name" required>
            <Input id="uf-name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Prof. Sharma" />
          </Field>
          <Field id="uf-email" label="Email address" required={!editing} help={editing ? 'The email cannot be changed.' : 'They sign in with this.'}>
            <Input id="uf-email" type="email" required readOnly={editing} autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@nktt.edu.in" />
          </Field>
          {!editing && (
            <Field id="uf-pass" label="First password" required help="At least 8 characters. Tell them to change it after signing in.">
              <Input id="uf-pass" type="password" required minLength={8} maxLength={72} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
          )}
          <Field id="uf-role" label="Role" help={isSelf ? 'You cannot change your own role.' : undefined}>
            <NativeSelect id="uf-role" value={role} disabled={isSelf} onChange={(e) => setRole(e.target.value)}>
              {roles.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </NativeSelect>
          </Field>
          {needsDept && (
            <Field id="uf-dept" label="Department" required help="This role can only see and edit pages of this department." error={deptError ? 'The department list could not be loaded. Close this window and try again.' : undefined}>
              <NativeSelect id="uf-dept" required disabled={isSelf} value={dept} onChange={(e) => setDept(e.target.value)}>
                <option value="">Choose a department</option>
                {departments.map((d) => (
                  <option key={d._id} value={d._id}>
                    {d.name} ({d.code})
                  </option>
                ))}
              </NativeSelect>
            </Field>
          )}
          {editing && !isSelf && (
            <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
              <div>
                <Label htmlFor="uf-active">Can sign in</Label>
                <p className="text-xs text-muted-foreground">Turn off when someone leaves. Their edits stay in the history.</p>
              </div>
              <Switch id="uf-active" checked={active} onCheckedChange={setActive} />
            </div>
          )}
          {error && (
            <p role="alert" className="text-sm font-medium text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || (needsDept && deptError)}>
              {busy ? 'Saving...' : editing ? 'Save changes' : 'Add team member'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
