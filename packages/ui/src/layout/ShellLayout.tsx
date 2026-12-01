import { useState, type ReactNode } from 'react';
import { Sidebar, type SidebarProps } from './Sidebar';
import { Topbar, type TopbarProps } from './Topbar';

export interface ShellLayoutProps {
  sidebar: Omit<SidebarProps, 'open' | 'onClose'>;
  topbar?: Omit<TopbarProps, 'onMenuClick'>;
  children: ReactNode;
}

/** App frame based on INV-KINPOWER: dark sidebar, sticky top bar, scrollable content area. */
export const ShellLayout = ({ sidebar, topbar, children }: ShellLayoutProps) => {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="flex h-screen w-full overflow-hidden bg-slate-50">
      <Sidebar {...sidebar} open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Topbar {...topbar} onMenuClick={() => setSidebarOpen(true)} />
        <main className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden bg-slate-50/60 px-4 py-6 lg:px-8">
          <div className="space-y-8">{children}</div>
        </main>
      </div>
    </div>
  );
};
