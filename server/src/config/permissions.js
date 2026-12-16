export const LEGACY_ROLES = Object.freeze(['superadmin', 'admin', 'editor']);

export const NKTT_ROLES = Object.freeze([
  'principal',
  'hod',
  'department_admin',
  'department_editor',
  'faculty',
  'reviewer',
  'viewer'
]);

export const ALL_ROLES = Object.freeze([...LEGACY_ROLES, ...NKTT_ROLES]);

export const PERMISSIONS = Object.freeze({
  // Sites & cloning
  SITES_READ: 'sites:read',
  SITES_CREATE: 'sites:create',
  SITES_UPDATE: 'sites:update',
  SITES_DELETE: 'sites:delete',
  SITES_SETTINGS_HEAD: 'sites:settings_head',
  CLONE_START: 'clone:start',
  CLONE_READ: 'clone:read',
  CLONE_CANCEL: 'clone:cancel',
  CLONE_RESYNC: 'clone:resync',

  // Pages & publishing
  PAGES_READ: 'pages:read',
  PAGES_CREATE: 'pages:create',
  PAGES_UPDATE: 'pages:update',
  PAGES_DELETE: 'pages:delete',
  PAGES_RESTORE: 'pages:restore',
  PAGES_DUPLICATE: 'pages:duplicate',
  PAGES_PUBLISH: 'pages:publish',
  PAGES_UNPUBLISH: 'pages:unpublish',
  PAGES_SUBMIT_REVIEW: 'pages:submit_review',
  PAGES_APPROVE: 'pages:approve',

  // Blocks
  BLOCKS_READ: 'blocks:read',
  BLOCKS_UPDATE: 'blocks:update',
  BLOCKS_DUPLICATE: 'blocks:duplicate',
  BLOCKS_EDIT_CODE: 'blocks:edit_code',
  BLOCKS_BULK_REPLACE: 'blocks:bulk_replace',

  // Collections & items
  COLLECTIONS_READ: 'collections:read',
  COLLECTIONS_CREATE: 'collections:create',
  COLLECTIONS_UPDATE: 'collections:update',
  COLLECTIONS_DELETE: 'collections:delete',
  COLLECTION_ITEMS_READ: 'collection_items:read',
  COLLECTION_ITEMS_CREATE: 'collection_items:create',
  COLLECTION_ITEMS_UPDATE: 'collection_items:update',
  COLLECTION_ITEMS_DELETE: 'collection_items:delete',
  COLLECTION_ITEMS_PUBLISH: 'collection_items:publish',

  // Media
  MEDIA_READ: 'media:read',
  MEDIA_UPLOAD: 'media:upload',
  MEDIA_UPDATE: 'media:update',
  MEDIA_REPLACE: 'media:replace',
  MEDIA_DELETE: 'media:delete',

  // Menus, forms, SEO, theme, versions, AI
  MENUS_READ: 'menus:read',
  MENUS_WRITE: 'menus:write',
  FORMS_READ: 'forms:read',
  FORMS_WRITE: 'forms:write',
  FORMS_SUBMISSIONS_READ: 'forms:submissions_read',
  FORMS_SUBMISSIONS_UPDATE: 'forms:submissions_update',
  FORMS_EXPORT: 'forms:export',
  SEO_READ: 'seo:read',
  SEO_WRITE: 'seo:write',
  THEME_READ: 'theme:read',
  THEME_UPDATE: 'theme:update',
  THEME_EDIT_GLOBAL_CSS: 'theme:edit_global_css',
  THEME_RESET: 'theme:reset',
  VERSIONS_READ: 'versions:read',
  VERSIONS_RESTORE: 'versions:restore',
  AI_USE: 'ai:use',

  // Users & permissions
  USERS_READ: 'users:read',
  USERS_CREATE: 'users:create',
  USERS_UPDATE: 'users:update',
  USERS_ASSIGN_PERMISSIONS: 'users:assign_permissions',

  // Departments
  DEPARTMENTS_READ: 'departments:read',
  DEPARTMENTS_CREATE: 'departments:create',
  DEPARTMENTS_UPDATE: 'departments:update',
  DEPARTMENTS_DELETE: 'departments:delete',

  // Audit
  AUDIT_READ: 'audit:read'
});

export const ALL_PERMISSION_KEYS = Object.freeze(Object.values(PERMISSIONS));
const PERMISSION_SET = new Set(ALL_PERMISSION_KEYS);

export const ROLE_META = Object.freeze({
  superadmin: { label: 'Superadmin', isLegacy: true, scope: 'global' },
  admin: { label: 'Admin', isLegacy: true, scope: 'global' },
  editor: { label: 'Editor', isLegacy: true, scope: 'global' },
  principal: { label: 'Principal', isLegacy: false, scope: 'global' },
  hod: { label: 'Head of Department (HOD)', isLegacy: false, scope: 'department' },
  department_admin: { label: 'Department Admin', isLegacy: false, scope: 'department' },
  department_editor: { label: 'Department Editor', isLegacy: false, scope: 'department' },
  faculty: { label: 'Faculty Contributor', isLegacy: false, scope: 'department' },
  reviewer: { label: 'Content Reviewer', isLegacy: false, scope: 'global' },
  viewer: { label: 'Department Viewer', isLegacy: false, scope: 'department' }
});

const ADMIN_PERMISSIONS = [
  PERMISSIONS.SITES_READ,
  PERMISSIONS.SITES_CREATE,
  PERMISSIONS.SITES_UPDATE,
  PERMISSIONS.CLONE_START,
  PERMISSIONS.CLONE_READ,
  PERMISSIONS.CLONE_CANCEL,
  PERMISSIONS.CLONE_RESYNC,
  PERMISSIONS.PAGES_READ,
  PERMISSIONS.PAGES_CREATE,
  PERMISSIONS.PAGES_UPDATE,
  PERMISSIONS.PAGES_DELETE,
  PERMISSIONS.PAGES_RESTORE,
  PERMISSIONS.PAGES_DUPLICATE,
  PERMISSIONS.PAGES_PUBLISH,
  PERMISSIONS.PAGES_UNPUBLISH,
  PERMISSIONS.PAGES_SUBMIT_REVIEW,
  PERMISSIONS.PAGES_APPROVE,
  PERMISSIONS.BLOCKS_READ,
  PERMISSIONS.BLOCKS_UPDATE,
  PERMISSIONS.BLOCKS_DUPLICATE,
  PERMISSIONS.BLOCKS_BULK_REPLACE,
  PERMISSIONS.COLLECTIONS_READ,
  PERMISSIONS.COLLECTIONS_CREATE,
  PERMISSIONS.COLLECTIONS_UPDATE,
  PERMISSIONS.COLLECTIONS_DELETE,
  PERMISSIONS.COLLECTION_ITEMS_READ,
  PERMISSIONS.COLLECTION_ITEMS_CREATE,
  PERMISSIONS.COLLECTION_ITEMS_UPDATE,
  PERMISSIONS.COLLECTION_ITEMS_DELETE,
  PERMISSIONS.COLLECTION_ITEMS_PUBLISH,
  PERMISSIONS.MEDIA_READ,
  PERMISSIONS.MEDIA_UPLOAD,
  PERMISSIONS.MEDIA_UPDATE,
  PERMISSIONS.MEDIA_REPLACE,
  PERMISSIONS.MEDIA_DELETE,
  PERMISSIONS.MENUS_READ,
  PERMISSIONS.MENUS_WRITE,
  PERMISSIONS.FORMS_READ,
  PERMISSIONS.FORMS_WRITE,
  PERMISSIONS.FORMS_SUBMISSIONS_READ,
  PERMISSIONS.FORMS_SUBMISSIONS_UPDATE,
  PERMISSIONS.FORMS_EXPORT,
  PERMISSIONS.SEO_READ,
  PERMISSIONS.SEO_WRITE,
  PERMISSIONS.THEME_READ,
  PERMISSIONS.THEME_UPDATE,
  PERMISSIONS.THEME_RESET,
  PERMISSIONS.VERSIONS_READ,
  PERMISSIONS.VERSIONS_RESTORE,
  PERMISSIONS.AI_USE,
  PERMISSIONS.USERS_READ,
  PERMISSIONS.USERS_CREATE,
  PERMISSIONS.USERS_UPDATE,
  PERMISSIONS.DEPARTMENTS_READ,
  PERMISSIONS.DEPARTMENTS_CREATE,
  PERMISSIONS.DEPARTMENTS_UPDATE,
  PERMISSIONS.DEPARTMENTS_DELETE
];

const EDITOR_PERMISSIONS = [
  PERMISSIONS.SITES_READ,
  PERMISSIONS.CLONE_READ,
  PERMISSIONS.PAGES_READ,
  PERMISSIONS.PAGES_CREATE,
  PERMISSIONS.PAGES_UPDATE,
  PERMISSIONS.PAGES_RESTORE,
  PERMISSIONS.PAGES_DUPLICATE,
  PERMISSIONS.PAGES_PUBLISH,
  PERMISSIONS.PAGES_UNPUBLISH,
  PERMISSIONS.BLOCKS_READ,
  PERMISSIONS.BLOCKS_UPDATE,
  PERMISSIONS.BLOCKS_DUPLICATE,
  PERMISSIONS.COLLECTIONS_READ,
  PERMISSIONS.COLLECTIONS_CREATE,
  PERMISSIONS.COLLECTIONS_UPDATE,
  PERMISSIONS.COLLECTIONS_DELETE,
  PERMISSIONS.COLLECTION_ITEMS_READ,
  PERMISSIONS.COLLECTION_ITEMS_CREATE,
  PERMISSIONS.COLLECTION_ITEMS_UPDATE,
  PERMISSIONS.COLLECTION_ITEMS_DELETE,
  PERMISSIONS.COLLECTION_ITEMS_PUBLISH,
  PERMISSIONS.MEDIA_READ,
  PERMISSIONS.MEDIA_UPLOAD,
  PERMISSIONS.MEDIA_UPDATE,
  PERMISSIONS.MEDIA_REPLACE,
  PERMISSIONS.MEDIA_DELETE,
  PERMISSIONS.MENUS_READ,
  PERMISSIONS.MENUS_WRITE,
  PERMISSIONS.FORMS_READ,
  PERMISSIONS.FORMS_WRITE,
  PERMISSIONS.FORMS_SUBMISSIONS_READ,
  PERMISSIONS.FORMS_SUBMISSIONS_UPDATE,
  PERMISSIONS.FORMS_EXPORT,
  PERMISSIONS.SEO_READ,
  PERMISSIONS.SEO_WRITE,
  PERMISSIONS.THEME_READ,
  PERMISSIONS.VERSIONS_READ,
  PERMISSIONS.VERSIONS_RESTORE,
  PERMISSIONS.AI_USE,
  PERMISSIONS.DEPARTMENTS_READ
];

const DEPARTMENT_EDITOR_PERMISSIONS = [
  PERMISSIONS.SITES_READ,
  PERMISSIONS.PAGES_READ,
  PERMISSIONS.PAGES_CREATE,
  PERMISSIONS.PAGES_UPDATE,
  PERMISSIONS.PAGES_DUPLICATE,
  PERMISSIONS.PAGES_SUBMIT_REVIEW,
  PERMISSIONS.BLOCKS_READ,
  PERMISSIONS.BLOCKS_UPDATE,
  PERMISSIONS.BLOCKS_DUPLICATE,
  PERMISSIONS.COLLECTIONS_READ,
  PERMISSIONS.COLLECTION_ITEMS_READ,
  PERMISSIONS.COLLECTION_ITEMS_CREATE,
  PERMISSIONS.COLLECTION_ITEMS_UPDATE,
  PERMISSIONS.MEDIA_READ,
  PERMISSIONS.MEDIA_UPLOAD,
  PERMISSIONS.MEDIA_UPDATE,
  PERMISSIONS.SEO_READ,
  PERMISSIONS.VERSIONS_READ,
  PERMISSIONS.AI_USE,
  PERMISSIONS.DEPARTMENTS_READ
];

const DEPARTMENT_ADMIN_PERMISSIONS = [
  ...DEPARTMENT_EDITOR_PERMISSIONS,
  PERMISSIONS.PAGES_RESTORE,
  PERMISSIONS.PAGES_PUBLISH,
  PERMISSIONS.PAGES_UNPUBLISH,
  PERMISSIONS.PAGES_APPROVE,
  PERMISSIONS.COLLECTION_ITEMS_PUBLISH,
  PERMISSIONS.MEDIA_REPLACE,
  PERMISSIONS.FORMS_READ,
  PERMISSIONS.FORMS_SUBMISSIONS_READ,
  PERMISSIONS.FORMS_SUBMISSIONS_UPDATE,
  PERMISSIONS.SEO_WRITE,
  PERMISSIONS.VERSIONS_RESTORE,
  PERMISSIONS.USERS_READ
];

export const ROLE_PERMISSIONS = Object.freeze({
  superadmin: Object.freeze([...ALL_PERMISSION_KEYS]),
  admin: Object.freeze([...ADMIN_PERMISSIONS]),
  editor: Object.freeze([...EDITOR_PERMISSIONS]),
  principal: Object.freeze([
    PERMISSIONS.SITES_READ,
    PERMISSIONS.PAGES_READ,
    PERMISSIONS.PAGES_CREATE,
    PERMISSIONS.PAGES_UPDATE,
    PERMISSIONS.PAGES_DELETE,
    PERMISSIONS.PAGES_RESTORE,
    PERMISSIONS.PAGES_DUPLICATE,
    PERMISSIONS.PAGES_PUBLISH,
    PERMISSIONS.PAGES_UNPUBLISH,
    PERMISSIONS.PAGES_APPROVE,
    PERMISSIONS.BLOCKS_READ,
    PERMISSIONS.BLOCKS_UPDATE,
    PERMISSIONS.BLOCKS_DUPLICATE,
    PERMISSIONS.COLLECTIONS_READ,
    PERMISSIONS.COLLECTIONS_CREATE,
    PERMISSIONS.COLLECTIONS_UPDATE,
    PERMISSIONS.COLLECTION_ITEMS_READ,
    PERMISSIONS.COLLECTION_ITEMS_CREATE,
    PERMISSIONS.COLLECTION_ITEMS_UPDATE,
    PERMISSIONS.COLLECTION_ITEMS_PUBLISH,
    PERMISSIONS.MEDIA_READ,
    PERMISSIONS.MEDIA_UPLOAD,
    PERMISSIONS.MEDIA_UPDATE,
    PERMISSIONS.MEDIA_REPLACE,
    PERMISSIONS.MENUS_READ,
    PERMISSIONS.MENUS_WRITE,
    PERMISSIONS.FORMS_READ,
    PERMISSIONS.FORMS_SUBMISSIONS_READ,
    PERMISSIONS.FORMS_EXPORT,
    PERMISSIONS.SEO_READ,
    PERMISSIONS.SEO_WRITE,
    PERMISSIONS.THEME_READ,
    PERMISSIONS.VERSIONS_READ,
    PERMISSIONS.VERSIONS_RESTORE,
    PERMISSIONS.USERS_READ,
    PERMISSIONS.USERS_CREATE,
    PERMISSIONS.USERS_UPDATE,
    PERMISSIONS.DEPARTMENTS_READ,
    PERMISSIONS.DEPARTMENTS_CREATE,
    PERMISSIONS.DEPARTMENTS_UPDATE,
    PERMISSIONS.AUDIT_READ
  ]),
  hod: Object.freeze([...DEPARTMENT_ADMIN_PERMISSIONS]),
  department_admin: Object.freeze([...DEPARTMENT_ADMIN_PERMISSIONS]),
  department_editor: Object.freeze([...DEPARTMENT_EDITOR_PERMISSIONS]),
  faculty: Object.freeze([...DEPARTMENT_EDITOR_PERMISSIONS]),
  reviewer: Object.freeze([
    PERMISSIONS.SITES_READ,
    PERMISSIONS.PAGES_READ,
    PERMISSIONS.PAGES_UPDATE,
    PERMISSIONS.PAGES_PUBLISH,
    PERMISSIONS.PAGES_UNPUBLISH,
    PERMISSIONS.PAGES_APPROVE,
    PERMISSIONS.BLOCKS_READ,
    PERMISSIONS.COLLECTIONS_READ,
    PERMISSIONS.COLLECTION_ITEMS_READ,
    PERMISSIONS.COLLECTION_ITEMS_UPDATE,
    PERMISSIONS.COLLECTION_ITEMS_PUBLISH,
    PERMISSIONS.MEDIA_READ,
    PERMISSIONS.SEO_READ,
    PERMISSIONS.VERSIONS_READ,
    PERMISSIONS.DEPARTMENTS_READ
  ]),
  viewer: Object.freeze([
    PERMISSIONS.SITES_READ,
    PERMISSIONS.PAGES_READ,
    PERMISSIONS.BLOCKS_READ,
    PERMISSIONS.COLLECTIONS_READ,
    PERMISSIONS.COLLECTION_ITEMS_READ,
    PERMISSIONS.MEDIA_READ,
    PERMISSIONS.MENUS_READ,
    PERMISSIONS.FORMS_READ,
    PERMISSIONS.FORMS_SUBMISSIONS_READ,
    PERMISSIONS.SEO_READ,
    PERMISSIONS.THEME_READ,
    PERMISSIONS.VERSIONS_READ,
    PERMISSIONS.DEPARTMENTS_READ
  ])
});

export function isLegacyRole(role) {
  return LEGACY_ROLES.includes(role);
}

export function isNkttRole(role) {
  return NKTT_ROLES.includes(role);
}

export function getRoleScope(role) {
  return ROLE_META[role]?.scope || 'department';
}

export function isValidPermission(permission) {
  return typeof permission === 'string' && PERMISSION_SET.has(permission);
}

/**
 * Resolves effective permissions for a user by combining role defaults with explicit grant/revoke overrides.
 */
export function resolveUserPermissions(user) {
  if (!user) return [];

  const base = ROLE_PERMISSIONS[user.role] || [];
  const effective = new Set(base);

  const grant = Array.isArray(user.permissionOverrides?.grant) ? user.permissionOverrides.grant : [];
  const revoke = Array.isArray(user.permissionOverrides?.revoke) ? user.permissionOverrides.revoke : [];

  for (const perm of grant) {
    if (PERMISSION_SET.has(perm)) {
      effective.add(perm);
    }
  }
  for (const perm of revoke) {
    effective.delete(perm);
  }

  return Array.from(effective).sort();
}

export function hasPermission(user, permission) {
  if (!user || !permission) return false;
  return resolveUserPermissions(user).includes(permission);
}

export function hasAnyPermission(user, permissions = []) {
  if (!user || !Array.isArray(permissions) || permissions.length === 0) return false;
  const effective = new Set(resolveUserPermissions(user));
  return permissions.some((p) => effective.has(p));
}

export function hasAllPermissions(user, permissions = []) {
  if (!user || !Array.isArray(permissions) || permissions.length === 0) return false;
  const effective = new Set(resolveUserPermissions(user));
  return permissions.every((p) => effective.has(p));
}

export function getUserAuthContext(user) {
  const role = user?.role || 'editor';
  const grant = Array.isArray(user?.permissionOverrides?.grant)
    ? user.permissionOverrides.grant.filter((p) => PERMISSION_SET.has(p))
    : [];
  const revoke = Array.isArray(user?.permissionOverrides?.revoke)
    ? user.permissionOverrides.revoke.filter((p) => PERMISSION_SET.has(p))
    : [];

  return {
    role,
    isLegacyRole: isLegacyRole(role),
    scope: getRoleScope(role),
    permissions: resolveUserPermissions(user),
    permissionOverrides: { grant, revoke }
  };
}
