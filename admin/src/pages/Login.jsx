import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Lock, Mail, ArrowRight, AlertCircle, Info } from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { BRAND } from '@/config/brand';
import { getErrorMessage } from '@/api/client';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const { login, user, loading, sessionExpired } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const from = typeof location.state?.from === 'string' && location.state.from.startsWith('/') ? location.state.from : '/';

  useDocumentTitle('Sign in');

  if (!loading && user) return <Navigate to={from} replace />;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(email, password);
      navigate(from, { replace: true });
    } catch (err) {
      setError(getErrorMessage(err, 'Could not sign in. Please check your email and password.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-md rounded-3xl border bg-card p-6 shadow-xl sm:p-8">
        <div className="mb-7 flex flex-col items-center text-center">
          <img src={BRAND.logo} alt={BRAND.logoAlt} width="96" height="96" className="mb-4 h-24 w-24 object-contain" />
          <h1 className="text-2xl font-extrabold tracking-tight">{BRAND.name}</h1>
          <p className="mt-1 text-sm text-muted-foreground">Sign in to update the college website</p>
        </div>

        {sessionExpired && !error && (
          <div role="status" className="mb-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            Your session ended, so please sign in again. You will come back to where you were.
          </div>
        )}
        {error && (
          <div role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-1.5">
            <Label htmlFor="login-email">Email address</Label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <Input
                id="login-email"
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@nktt.edu.in"
                className="pl-10"
              />
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="login-password">Password</Label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <Input
                id="login-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="pl-10"
              />
            </div>
          </div>

          <Button type="submit" disabled={submitting} size="lg" className="w-full">
            {submitting ? 'Signing in...' : 'Sign in'}
            {!submitting && <ArrowRight />}
          </Button>
          <p className="text-center text-xs text-muted-foreground">
            <Link to="/forgot-password" className="font-medium text-primary underline">
              Forgot your password?
            </Link>
          </p>
        </form>
      </div>
    </main>
  );
}
