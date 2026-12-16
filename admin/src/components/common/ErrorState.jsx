import { AlertTriangle, RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export function ErrorState({
  title = 'We could not load this',
  message = 'Please check your internet connection and try again.',
  onRetry,
  className
}) {
  return (
    <div role="alert" className={cn('rounded-2xl border border-rose-200 bg-rose-50 p-8 text-center', className)}>
      <AlertTriangle className="mx-auto mb-3 h-8 w-8 text-rose-600" aria-hidden="true" />
      <h2 className="text-base font-semibold text-rose-900">{title}</h2>
      <p className="mx-auto mt-1 max-w-md text-sm text-rose-800">{message}</p>
      {onRetry && (
        <Button variant="outline" className="mt-4" onClick={onRetry}>
          <RotateCw /> Try again
        </Button>
      )}
    </div>
  );
}
