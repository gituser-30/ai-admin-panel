import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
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
  ScrollText,
  GraduationCap,
  X,
  ChevronDown
} from 'lucide-react';
import { useAuthStore, useSiteStore } from '../store/authStore';
import { hasPermission, ROLE_LABELS } from '../utils/permissions';

const navItems = [
  { to: '/', label: 'Home', icon: LayoutDashboard, end: true },
  { to: '/clone', label: 'Clone a Website', icon: Wand2, permission: 'clone:start' },
  { to: '/pages', label: 'Pages', icon: FileText, permission: 'pages:read' },
  { to: '/programs', label: 'Programs', icon: GraduationCap, permission: 'collections:read' },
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
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    fetchSites();
  }, [fetchSites]);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="h-screen overflow-hidden flex flex-col lg:flex-row bg-[#F5F7FA]">
      {/* Mobile Top Bar */}
      <div className="lg:hidden bg-[#17365D] text-white px-4 py-3 flex items-center justify-between shrink-0 border-b border-white/10">
        <div className="flex items-center gap-2.5">
          <img
            src="https://www.nktt.edu.in/common/assets/img/logo-wide1.png"
            alt="NKTT College Logo"
            width="32"
            height="32"
            className="h-8 w-auto object-contain rounded bg-white p-0.5"
          />
          <span className="font-bold text-sm tracking-tight">NKTT CMS</span>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen((o) => !o)}
          className="p-2 rounded-lg text-slate-200 hover:bg-white/10"
          aria-label="Toggle navigation menu"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <MenuIcon className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/50 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Dark Navy Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-[#17365D] text-white flex flex-col shrink-0 transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-5 border-b border-white/10">
          <div className="flex flex-col items-center text-center gap-2">
            <img
              src="https://www.nktt.edu.in/common/assets/img/logo-wide1.png"
              alt="NKTT College Logo"
              width="160"
              height="64"
              className="h-16 w-auto max-w-[160px] object-contain mx-auto rounded-lg bg-white p-1 shadow-sm"
            />
            <div className="min-w-0">
              <div className="font-bold text-white leading-tight text-base tracking-tight">
                NKTT CMS
              </div>
              <div className="text-[11px] text-slate-300">College Website Manager</div>
            </div>
          </div>

          {sites.length > 0 && (
            <div className="mt-4 pt-4 border-t border-white/10">
              <label htmlFor="active-site-select" className="text-[11px] font-medium text-slate-300/90 block mb-1.5">
                Active Website
              </label>
              <div className="relative">
                <Globe className="w-3.5 h-3.5 text-slate-300 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  id="active-site-select"
                  aria-label="Active Website"
                  value={currentSite?._id || ''}
                  onChange={(e) => {
                    const found = sites.find((s) => s._id === e.target.value);
                    if (found) setCurrentSite(found);
                  }}
                  className="w-full appearance-none bg-[#102744] border border-white/15 rounded-lg pl-8 pr-8 py-2 text-xs font-medium text-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                >
                  {sites.map((s) => (
                    <option key={s._id} value={s._id} className="bg-[#17365D] text-white">
                      {s.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-300 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
              {currentSite && (
                <a
                  href={`/sites/${currentSite.domain}/`}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  View live website
                </a>
              )}
            </div>
          )}
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems
            .filter(
              (item) =>
                (!item.superadminOnly || user?.role === 'superadmin') &&
                (!item.permission || hasPermission(user, item.permission))
            )
            .map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3.5 py-2 rounded-xl text-[13px] font-medium transition-all duration-150 ${
                      isActive
                        ? 'bg-[#2563EB] text-white font-semibold shadow-sm'
                        : 'text-slate-200 hover:bg-white/10 hover:text-white hover:translate-x-0.5'
                    }`
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </NavLink>
              );
            })}
        </nav>

        <div className="p-4 border-t border-white/10 bg-[#132D4E]">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-white truncate">{user?.name}</div>
              <div className="text-xs text-slate-300 truncate">
                {ROLE_LABELS[user?.role] || user?.role}
              </div>
            </div>
            <button
              onClick={handleLogout}
              title="Sign out"
              className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      <main className="flex-1 min-w-0 overflow-y-auto bg-[#F5F7FA]">
        <div className="max-w-7xl mx-auto p-5 md:p-8">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
