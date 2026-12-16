import { cn } from '@/lib/utils';

function Skeleton({ className, ...props }) {
  return <div className={cn('animate-pulse rounded-md bg-slate-200', className)} aria-hidden="true" {...props} />;
}

export { Skeleton };
