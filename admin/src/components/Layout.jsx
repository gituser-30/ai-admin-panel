import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useEffect } from 'react';
import {
  LayoutDashboard,
  Wand2,
  FileText,
  Layers,
  Image as ImageIcon,
  Menu as MenuIcon,
  MessageSquare,
  Search,
  Palette,
  History,
  Users,
  Settings,
  Trash2,
  LogOut,
  ExternalLink,
  Globe,
  CheckSquare,
  ScrollText
} from 'lucide-react';
import { useAuthStore, useSiteStore } from '../store/authStore';
import { hasPermission, ROLE_LABELS } from '../utils/permissions';

const navItems = [
  { to: '/', label: 'Home', icon: LayoutDashboard, end: true },
  { to: '/clone', label: 'Clone a Website', icon: Wand2, permission: 'clone:start' },
  { to: '/pages', label: 'Pages', icon: FileText, permission: 'pages:read' },
  { to: '/approvals', label: 'Approvals', icon: CheckSquare, permission: 'pages:approve' },
  { to: '/collections', label: 'Lists & Items', icon: Layers, permission: 'collections:read' },
  { to: '/media', label: 'Pictures & Files', icon: ImageIcon, permission: 'media:read' },
  { to: '/menus', label: 'Navigation Menus', icon: MenuIcon, permission: 'menus:read' },
  { to: '/forms', label: 'Forms & Messages', icon: MessageSquare, permission: 'forms:read' },
  { to: '/seo', label: 'Google & Sharing', icon: Search, permission: 'seo:read' },
  { to: '/theme', label: 'Design & Colors', icon: Palette, permission: 'theme:update' },
  { to: '/history', label: 'History & Undo', icon: History, permission: 'versions:read' },
  { to: '/users', label: 'Team Members', icon: Users, permission: 'users:read' },
  { to: '/audit-logs', label: 'Audit Logs', icon: ScrollText, superadminOnly: true },
  { to: '/settings', label: 'Settings', icon: Settings, permission: 'sites:update' },
  { to: '/trash', label: 'Trash', icon: Trash2, permission: 'pages:read' }
];

export function Layout() {
  const { user, logout } = useAuthStore();
  const { sites, currentSite, setCurrentSite, fetchSites } = useSiteStore();
  const navigate = useNavigate();

  useEffect(() => {
    fetchSites();
  }, [fetchSites]);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="h-screen overflow-hidden flex bg-slate-50">
      <aside className="w-64 bg-white border-r border-slate-200 flex flex-col shrink-0">
        <div className="p-4 border-b border-slate-200">
          <div className="flex flex-col items-center text-center gap-2">
            <img
              src="https://www.nktt.edu.in/common/assets/img/logo-wide1.png"
              alt="NKTT College Logo"
              className="h-20 w-auto max-w-[180px] object-contain mx-auto drop-shadow-sm"
            />
            <div className="min-w-0">
              <div className="font-bold text-slate-900 leading-tight text-sm tracking-tight">NKTT CMS</div>
              <div className="text-[11px] text-slate-500">College Website Manager</div>
            </div>
          </div>

          {sites.length > 0 && (
            <div className="mt-4">
              <label className="text-xs font-medium text-slate-500 block mb-1">Active Website</label>
              <div className="relative">
                <select
                  value={currentSite?._id || ''}
                  onChange={(e) => {
                    const found = sites.find((s) => s._id === e.target.value);
                    if (found) setCurrentSite(found);
                  }}
                  className="w-full appearance-none bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
                >
                  {sites.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              {currentSite && (
                <a
                  href={`/sites/${currentSite.domain}/`}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-brand-600 hover:text-brand-700"
                >
                  <Globe className="w-3.5 h-3.5" />
                  View live website
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          )}
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems
            .filter((item) => (!item.superadminOnly || user?.role === 'superadmin') && (!item.permission || hasPermission(user, item.permission)))
            .map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-brand-50 text-brand-700'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
        </nav>

        <div className="p-4 border-t border-slate-200 bg-slate-50/50">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-sm font-medium text-slate-900 truncate">{user?.name}</div>
              <div className="text-xs text-slate-500">{ROLE_LABELS[user?.role] || user?.role}</div>
            </div>
            <button
              onClick={handleLogout}
              title="Sign out"
              className="p-2 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      <main className="flex-1 min-w-0 overflow-y-auto">
        <div className="max-w-7xl mx-auto p-6 md:p-8">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
