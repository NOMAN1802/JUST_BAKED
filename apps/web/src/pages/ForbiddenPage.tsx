import { ShieldX } from 'lucide-react';
import { EmptyState, PageHeader } from '@jb/ui';

export const ForbiddenPage = () => (
  <>
    <PageHeader title="No access" />
    <EmptyState
      icon={<ShieldX className="h-8 w-8" />}
      title="Your role cannot open this screen"
      description="Ask your administrator if you need access."
    />
  </>
);
