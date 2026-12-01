import { Hammer } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { EmptyState, PageHeader } from '@jb/ui';
import { linkForPath } from '@/routes/navigation';

export const ComingSoonPage = () => {
  const { pathname } = useLocation();
  const link = linkForPath(pathname);
  return (
    <>
      <PageHeader title={link?.label ?? 'Not found'} />
      <EmptyState
        icon={<Hammer className="h-8 w-8" />}
        title={link ? 'Not built yet' : 'Page not found'}
        description={link?.phase ? `This screen is planned for Phase ${link.phase}.` : undefined}
      />
    </>
  );
};
