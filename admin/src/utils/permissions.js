export const ROLE_LABELS = {
  superadmin: 'Superadmin',
  admin: 'Admin (full manager)',
  editor: 'Editor (text & pictures)',
  principal: 'Principal',
  hod: 'Head of Department (HOD)',
  department_admin: 'Department Admin',
  department_editor: 'Department Editor',
  faculty: 'Faculty Contributor',
  reviewer: 'Content Reviewer',
  viewer: 'Department Viewer'
};

export const DEPARTMENT_SCOPED_ROLES = new Set([
  'hod',
  'department_admin',
  'department_editor',
  'faculty',
  'viewer'
]);

export const ASSIGNABLE_ROLES = [
  { value: 'editor', label: 'Editor (text & pictures)' },
  { value: 'admin', label: 'Admin (full manager)' },
  { value: 'principal', label: 'Principal (global oversight)' },
  { value: 'hod', label: 'Head of Department (HOD)' },
  { value: 'department_admin', label: 'Department Admin' },
  { value: 'department_editor', label: 'Department Editor' },
  { value: 'faculty', label: 'Faculty Contributor' },
  { value: 'reviewer', label: 'Content Reviewer' },
  { value: 'viewer', label: 'Department Viewer (read-only)' }
];

export function hasPermission(user, permission) {
  if (!user || !permission) return false;
  if (Array.isArray(user.permissions)) {
    return user.permissions.includes(permission);
  }
  return user.role === 'superadmin';
}

export function hasAnyPermission(user, permissions = []) {
  if (!user || !Array.isArray(permissions) || permissions.length === 0) return false;
  return permissions.some((p) => hasPermission(user, p));
}

export function isDepartmentScopedRole(role) {
  return DEPARTMENT_SCOPED_ROLES.has(role);
}
