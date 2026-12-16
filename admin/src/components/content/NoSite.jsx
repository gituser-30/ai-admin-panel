import { Globe } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';

export function NoSite() {
  return (
    <EmptyState
      icon={Globe}
      title="Your website is not set up yet"
      description="Please contact the NKTT web administrator to link your account to the website."
    />
  );
}
