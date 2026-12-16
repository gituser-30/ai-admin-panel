import { Toaster as Sonner } from 'sonner';

// Toasts: bottom-right, screen-reader announced, pause on hover (sonner defaults).
export function Toaster(props) {
  return (
    <Sonner
      position="bottom-right"
      closeButton
      richColors
      duration={5000}
      toastOptions={{ classNames: { toast: 'rounded-xl text-sm font-medium' } }}
      {...props}
    />
  );
}
