import { ChevronDown, X } from 'lucide-react';
import { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { cn } from '../lib/cn';
import { isNavGroup, type NavGroupItem, type NavItem, type NavLinkItem } from './types';

export interface SidebarProps {
  brand: string;
  brandMark?: string;
  logoUrl?: string;
  items: NavItem[];
  open: boolean;
  onClose: () => void;
}

const linkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'flex items-center gap-3 rounded-sm px-3 py-2 text-sm font-medium transition-colors',
    isActive
      ? 'bg-brand font-semibold text-white shadow-sm'
      : 'text-fg-2 hover:bg-surface-2 hover:text-brand-fg',
  );

const LinkRow = ({ item, onNavigate }: { item: NavLinkItem; onNavigate: () => void }) => (
  <NavLink to={item.to} end={item.to === '/'} className={linkClass} onClick={onNavigate}>
    <item.icon className="h-4 w-4 shrink-0" />
    <span className="flex-1 truncate">{item.label}</span>
    {item.badge !== undefined && (
      <span className="rounded-full bg-danger px-2 py-0.5 text-[10px] font-bold text-white ring-2 ring-surface">
        {item.badge}
      </span>
    )}
  </NavLink>
);

const GroupRow = ({ item, onNavigate }: { item: NavGroupItem; onNavigate: () => void }) => {
  const { pathname } = useLocation();
  const containsActive = item.children.some((c) => pathname.startsWith(c.to));
  const [expanded, setExpanded] = useState(containsActive);

  return (
    <div>
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className={cn(
          'flex w-full items-center gap-3 rounded-sm px-3 py-2 text-sm font-medium transition-colors',
          containsActive
            ? 'font-semibold text-brand-fg'
            : 'text-fg-2 hover:bg-surface-2 hover:text-brand-fg',
        )}
      >
        <item.icon className="h-4 w-4 shrink-0" />
        <span className="flex-1 truncate text-left">{item.label}</span>
        <ChevronDown className={cn('h-4 w-4 transition-transform', expanded && 'rotate-180')} />
      </button>
      {expanded && (
        <div className="mt-1 ml-4 space-y-1 border-l border-line pl-3">
          {item.children.map((child) => (
            <LinkRow key={child.to} item={child} onNavigate={onNavigate} />
          ))}
        </div>
      )}
    </div>
  );
};

const SidebarBody = ({ brand, brandMark, logoUrl, items, onClose }: Omit<SidebarProps, 'open'>) => (
  <div className="flex h-full w-64 flex-col border-r border-line bg-surface">
    <div className="flex h-16 items-center gap-3 border-b border-line px-5">
      {logoUrl ? (
        <img src={logoUrl} alt={brand} className="h-8 w-8 rounded-sm object-contain" />
      ) : (
        <span className="inline-flex h-8 w-8 items-center justify-center rounded-sm bg-linear-to-br from-brand to-accent text-sm font-bold text-white">
          {brandMark ?? brand.slice(0, 2).toUpperCase()}
        </span>
      )}
      <span className="text-lg font-bold tracking-tight text-fg">{brand}</span>
      <button
        type="button"
        onClick={onClose}
        className="ml-auto rounded-sm p-1 text-fg-subtle hover:text-fg lg:hidden"
        aria-label="Close menu"
      >
        <X className="h-5 w-5" />
      </button>
    </div>
    <nav className="sidebar-nav flex-1 space-y-1 px-3 py-4" aria-label="Main">
      {items.map((item) =>
        isNavGroup(item) ? (
          <GroupRow key={item.label} item={item} onNavigate={onClose} />
        ) : (
          <LinkRow key={item.to} item={item} onNavigate={onClose} />
        ),
      )}
    </nav>
  </div>
);

/** Sidebar: fixed on desktop, slide-in drawer on tablet and phone. */
export const Sidebar = ({ open, ...props }: SidebarProps) => (
  <>
    <aside className="hidden h-full shrink-0 lg:block">
      <SidebarBody {...props} />
    </aside>
    {open && (
      <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true">
        <div
          className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
          onClick={props.onClose}
          aria-hidden="true"
        />
        <div className="relative h-full w-64 shadow-xl">
          <SidebarBody {...props} />
        </div>
      </div>
    )}
  </>
);
