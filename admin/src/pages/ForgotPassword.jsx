import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '@/api/client';
import { getErrorMessage } from '@/lib/api';
import { BRAND } from '@/config/brand';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/settings/Field';

export function ForgotPassword() {
  useDocumentTitle('Forgot password');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.post('/auth/forgot', { email: email.trim() });
      setSent(true);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not send the request. Please try again in a few minutes.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-md rounded-3xl border bg-card p-6 shadow-xl sm:p-8">
        <img src={BRAND.logo} alt={BRAND.logoAlt} width="72" height="72" className="mx-auto mb-3 h-[72px] w-[72px] object-contain" />
        <h1 className="text-center text-xl font-extrabold">Forgot your password?</h1>
        {sent ? (
          <div className="mt-5 space-y-4 text-sm" role="status">
            <p>If that email address belongs to a team member and email is set up, a link to choose a new password is on its way. It works once for 30 minutes.</p>
            <p className="text-muted-foreground">Nothing arrived? Ask the NKTT web administrator to set a temporary password for you.</p>
            <Button asChild className="w-full">
              <Link to="/login">Back to sign in</Link>
            </Button>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-5 space-y-4">
            <p className="text-sm text-muted-foreground">Type the email you sign in with. If email is set up, we send you a link.</p>
            <Field id="fp-email" label="Email address" error={error}>
              <Input id="fp-email" type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? 'Sending...' : 'Send me a link'}
            </Button>
            <p className="text-center text-sm">
              <Link to="/login" className="font-medium text-primary underline">
                Back to sign in
              </Link>
            </p>
          </form>
        )}
      </div>
    </main>
  );
}
