import {
  LayoutDashboard, Wand2, FileText, Layers, Image as ImageIcon, Menu as MenuIcon, MessageSquare,
  Search, Palette, History, Users, Settings, Trash2, CheckSquare, ScrollText, GraduationCap
} from 'lucide-react';

// Single source for the sidebar and for route guards (see RequirePermission in App.jsx).
// permission: needed to see the screen (a list means any one of them). superadminOnly: role check. cloneOnly: needs cloneEnabled.
export const NAV_ITEMS = [
  { to: '/', label: 'Home', title: 'Home', icon: LayoutDashboard, end: true },
  { to: '/clone', label: 'Clone a Website', title: 'Clone a website', icon: Wand2, permission: 'clone:start', cloneOnly: true },
  { to: '/pages', label: 'Pages', title: 'Pages', icon: FileText, permission: 'pages:read' },
  { to: '/programs', label: 'Programs', title: 'Programs', icon: GraduationCap, permission: 'collections:read' },
  { to: '/approvals', label: 'Approvals', title: 'Approvals', icon: CheckSquare, permission: ['pages:approve', 'pages:submit_review'] },
  { to: '/collections', label: 'Lists', title: 'Lists', icon: Layers, permission: 'collections:read' },
  { to: '/media', label: 'Pictures & Files', title: 'Pictures and files', icon: ImageIcon, permission: 'media:read' },
  { to: '/menus', label: 'Menus', title: 'Menus', icon: MenuIcon, permission: 'menus:read' },
  { to: '/forms', label: 'Forms & Messages', title: 'Forms and messages', icon: MessageSquare, permission: 'forms:read' },
  { to: '/seo', label: 'Google & Sharing', title: 'Google and sharing', icon: Search, permission: 'seo:read' },
  { to: '/theme', label: 'Colors & Fonts', title: 'Colors and fonts', icon: Palette, permission: 'theme:update' },
  { to: '/history', label: 'History & Undo', title: 'History and undo', icon: History, permission: 'versions:read' },
  { to: '/users', label: 'Team Members', title: 'Team members', icon: Users, permission: 'users:read' },
  { to: '/audit-logs', label: 'Activity Log', title: 'Activity log', icon: ScrollText, superadminOnly: true },
  { to: '/settings', label: 'Settings', title: 'Settings', icon: Settings, permission: 'sites:update' },
  { to: '/trash', label: 'Trash', title: 'Trash', icon: Trash2, permission: 'pages:read' }
];

export function canSeeNavItem(item, user, cloneEnabled) {
  if (item.cloneOnly && !cloneEnabled) return false;
  if (item.superadminOnly && user?.role !== 'superadmin') return false;
  if (item.permission) {
    const anyOf = [].concat(item.permission);
    return Array.isArray(user?.permissions) ? anyOf.some((p) => user.permissions.includes(p)) : user?.role === 'superadmin';
  }
  return true;
}

export function titleForPath(pathname) {
  const hit = NAV_ITEMS.filter((i) => (i.end ? pathname === i.to : pathname.startsWith(i.to))).pop();
  return hit?.title || '';
}
