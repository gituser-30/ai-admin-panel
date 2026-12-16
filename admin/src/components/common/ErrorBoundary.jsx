import { Component } from 'react';
import { BRAND } from '@/config/brand';

// Last-resort screen if a page crashes. Plain words, one clear action.
export class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('Screen crashed:', error, info?.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="flex min-h-screen items-center justify-center bg-background p-6">
        <div className="max-w-md rounded-2xl border bg-card p-8 text-center shadow-sm">
          <img src={BRAND.logo} alt="" className="mx-auto mb-4 h-14 w-14 object-contain" />
          <h1 className="text-xl font-bold">Something went wrong</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            This screen stopped working. Your saved work is safe. Please reload the page. If this keeps
            happening, tell the NKTT web administrator.
          </p>
          <div className="mt-5 flex justify-center gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              Reload page
            </button>
            <a href="/" className="rounded-lg border bg-card px-4 py-2 text-sm font-medium hover:bg-accent">
              Go to Home
            </a>
          </div>
        </div>
      </div>
    );
  }
}
