import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '@/api/client';
import { getErrorMessage } from '@/lib/api';
import { BRAND } from '@/config/brand';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/settings/Field';

export function ResetPassword() {
  useDocumentTitle('Choose a new password');
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (password.length < 8) return setError('The password needs at least 8 characters.');
    if (password !== again) return setError('The two passwords are not the same.');
    setBusy(true);
    try {
      await api.post('/auth/reset', { token, password });
      setDone(true);
    } catch (err) {
      setError(getErrorMessage(err, 'This link is no longer valid. Ask for a new one.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-md rounded-3xl border bg-card p-6 shadow-xl sm:p-8">
        <img src={BRAND.logo} alt={BRAND.logoAlt} width="72" height="72" className="mx-auto mb-3 h-[72px] w-[72px] object-contain" />
        <h1 className="text-center text-xl font-extrabold">Choose a new password</h1>
        {!token ? (
          <div className="mt-5 space-y-4 text-sm">
            <p role="alert">This link is incomplete. Open the link from your email again, or ask for a new one.</p>
            <Button asChild className="w-full">
              <Link to="/forgot-password">Ask for a new link</Link>
            </Button>
          </div>
        ) : done ? (
          <div className="mt-5 space-y-4 text-sm" role="status">
            <p>Your password was changed. You can sign in now.</p>
            <Button asChild className="w-full">
              <Link to="/login">Go to sign in</Link>
            </Button>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-5 space-y-4">
            <Field id="rp-pass" label="New password" help="At least 8 characters." required>
              <Input id="rp-pass" type="password" required minLength={8} maxLength={72} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
            <Field id="rp-again" label="New password again" required error={error}>
              <Input id="rp-again" type="password" required autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
            </Field>
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? 'Saving...' : 'Save new password'}
            </Button>
            {error.includes('link') && (
              <p className="text-center text-sm">
                <Link to="/forgot-password" className="font-medium text-primary underline">
                  Ask for a new link
                </Link>
              </p>
            )}
          </form>
        )}
      </div>
    </main>
  );
}
