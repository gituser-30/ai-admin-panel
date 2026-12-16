import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { ChevronsUpDown, ExternalLink, LogOut, Menu as MenuIcon, Globe } from 'lucide-react';
import { useAuthStore, useSiteStore } from '@/store/authStore';
import { siteViewUrl, useConfigStore } from '@/store/configStore';
import { ROLE_LABELS } from '@/utils/permissions';
import { BRAND } from '@/config/brand';
import { NAV_ITEMS, canSeeNavItem, titleForPath } from '@/config/navigation';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { TooltipProvider } from '@/components/ui/tooltip';
import { NativeSelect } from '@/components/ui/native-select';
import { Label } from '@/components/ui/label';
import { LoadingState } from '@/components/common/LoadingState';
import { ErrorState } from '@/components/common/ErrorState';

function initials(name = '') {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('') || '?';
}

function SidebarBody({ onNavigate }) {
  const { user, logout } = useAuthStore();
  const { sites, currentSite, setCurrentSite } = useSiteStore();
  const config = useConfigStore();
  const navigate = useNavigate();
  const viewUrl = siteViewUrl(config, currentSite);
  const items = NAV_ITEMS.filter((i) => canSeeNavItem(i, user, config.cloneEnabled));
  const showSwitcher = config.cloneEnabled && sites.length > 1;

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="flex h-full flex-col bg-sidebar text-white">
      <div className="border-b border-white/10 p-5">
        <Link to="/" onClick={onNavigate} className="flex items-center gap-3 rounded-lg">
          <img
            src={BRAND.logo}
            alt=""
            width="44"
            height="44"
            className="h-11 w-11 shrink-0 rounded-lg bg-white object-contain p-1"
          />
          <div className="min-w-0">
            <div className="text-base font-bold leading-tight tracking-tight">{BRAND.short} College</div>
            <div className="text-[11px] text-slate-300">Website Manager</div>
          </div>
        </Link>

        {showSwitcher && (
          <div className="mt-4 border-t border-white/10 pt-4">
            <Label htmlFor="active-site-select" className="mb-1.5 flex items-center gap-1 text-[11px] text-slate-300">
              <Globe className="h-3 w-3" aria-hidden="true" /> Website
            </Label>
            <NativeSelect
              id="active-site-select"
              value={currentSite?._id || ''}
              onChange={(e) => {
                const found = sites.find((s) => s._id === e.target.value);
                if (found) setCurrentSite(found);
              }}
              className="h-9 border-white/15 bg-sidebar-deep text-xs text-white"
            >
              {sites.map((s) => (
                <option key={s._id} value={s._id}>{s.name}</option>
              ))}
            </NativeSelect>
          </div>
        )}

        {viewUrl && (
          <a
            href={viewUrl}
            target="_blank"
            rel="noreferrer"
            className="mt-3 inline-flex items-center gap-1.5 rounded text-xs font-medium text-slate-200 hover:text-white"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            View the website
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        )}
      </div>

      <nav aria-label="Main" className="flex-1 space-y-1 overflow-y-auto p-3">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onNavigate}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors focus-visible:ring-offset-sidebar ${
                  isActive
                    ? 'bg-primary text-white shadow-sm ring-1 ring-white/20'
                    : 'text-slate-100 hover:bg-white/10 hover:text-white'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="border-t border-white/10 bg-sidebar-deep p-3">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-white/10 focus-visible:ring-offset-sidebar"
              aria-label="Your account menu"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/15 text-sm font-semibold">
                {initials(user?.name)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{user?.name}</span>
                <span className="block truncate text-xs text-slate-300">{ROLE_LABELS[user?.role] || user?.role}</span>
              </span>
              <ChevronsUpDown className="h-4 w-4 shrink-0 text-slate-300" aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" side="top" className="w-60">
            <DropdownMenuLabel>
              <div className="truncate">{user?.name}</div>
              <div className="truncate text-xs font-normal text-muted-foreground">{user?.email}</div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={handleLogout}>
              <LogOut aria-hidden="true" /> Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}

export function Layout() {
  const { pathname } = useLocation();
  const { fetchSites, loaded, error } = useSiteStore();
  const [mobileOpen, setMobileOpen] = useState(false);

  useDocumentTitle(titleForPath(pathname));

  useEffect(() => {
    fetchSites();
  }, [fetchSites]);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  return (
    <TooltipProvider delayDuration={200}>
    <div className="flex h-screen flex-col overflow-hidden bg-background lg:flex-row">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[80] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-slate-900 focus:shadow-lg"
      >
        Skip to main content
      </a>

      <header className="flex shrink-0 items-center justify-between border-b border-white/10 bg-sidebar px-4 py-3 text-white lg:hidden">
        <Link to="/" className="flex items-center gap-2.5 rounded-lg">
          <img src={BRAND.logo} alt="" width="32" height="32" className="h-8 w-8 rounded bg-white object-contain p-0.5" />
          <span className="text-sm font-bold tracking-tight">{BRAND.short} Website Manager</span>
        </Link>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="text-white hover:bg-white/10 hover:text-white"
          onClick={() => setMobileOpen(true)}
          aria-label="Open menu"
          aria-expanded={mobileOpen}
        >
          <MenuIcon className="h-5 w-5" />
        </Button>
      </header>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="border-0 bg-sidebar p-0 text-white" hideClose>
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <SheetDescription className="sr-only">Pages of the website manager</SheetDescription>
          <SidebarBody onNavigate={() => setMobileOpen(false)} />
        </SheetContent>
      </Sheet>

      <aside className="hidden w-64 shrink-0 lg:block" aria-label="Sidebar">
        <SidebarBody />
      </aside>

      <main id="main-content" tabIndex={-1} className="min-w-0 flex-1 overflow-y-auto bg-background focus:outline-none">
        <div className="mx-auto max-w-7xl p-5 md:p-8">
          {!loaded ? (
            <LoadingState label="Loading your website" />
          ) : error ? (
            <ErrorState
              title="We could not load your website"
              message="Please check your internet connection and try again."
              onRetry={() => fetchSites(true)}
            />
          ) : (
            <Outlet />
          )}
        </div>
      </main>
    </div>
    </TooltipProvider>
  );
}
