import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { api } from '@/api/client';
import { getErrorMessage } from '@/lib/api';
import { useSiteStore } from '@/store/authStore';
import { addToast } from '@/components/ui/Toast';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field } from '@/components/settings/Field';
import { useUnsavedGuard } from '@/components/settings/useUnsavedGuard';

const ANALYTICS_RE = /^(|G-[A-Z0-9]{4,}|UA-\d+-\d+|AW-\d+)$/;
const GTM_RE = /^(|GTM-[A-Z0-9]{4,10})$/;
const ADDRESS_KEYS = ['streetAddress', 'addressLocality', 'addressRegion', 'postalCode', 'addressCountry'];

function fromSite(site) {
  const s = site?.settings || {};
  const o = s.organization || {};
  const a = typeof o.address === 'string' ? { streetAddress: o.address } : o.address || {};
  return {
    name: site?.name || '',
    maintenanceMode: Boolean(s.maintenanceMode),
    analyticsId: s.analyticsId || '',
    gtmId: s.gtmId || '',
    googleSiteVerification: s.googleSiteVerification || '',
    legalName: o.legalName || '',
    telephone: o.telephone || '',
    email: o.email || '',
    logo: o.logo || '',
    sameAs: (Array.isArray(o.sameAs) ? o.sameAs : []).join('\n'),
    ...Object.fromEntries(ADDRESS_KEYS.map((k) => [k, a[k] || '']))
  };
}

export function Settings() {
  useDocumentTitle('Settings');
  const { currentSite, fetchSites } = useSiteStore();
  const [f, setF] = useState(() => fromSite(currentSite));
  const [saved, setSaved] = useState(() => JSON.stringify(fromSite(currentSite)));
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState({});

  useEffect(() => {
    const next = fromSite(currentSite);
    setF(next);
    setSaved(JSON.stringify(next));
  }, [currentSite]);

  const dirty = JSON.stringify(f) !== saved;
  useUnsavedGuard(dirty);
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));

  if (!currentSite) {
    return <EmptyState title="Your website is not set up yet" description="Please contact the NKTT web administrator." />;
  }

  const validate = () => {
    const err = {};
    if (!f.name.trim()) err.name = 'Enter the website name.';
    if (!ANALYTICS_RE.test(f.analyticsId.trim())) err.analyticsId = 'This should look like G-XXXXXXXXXX. Leave it empty to turn it off.';
    if (!GTM_RE.test(f.gtmId.trim())) err.gtmId = 'This should look like GTM-XXXXXXX. Leave it empty if you do not use it.';
    if (f.email.trim() && !/^\S+@\S+\.\S+$/.test(f.email.trim())) err.email = 'Enter a valid email address.';
    const bad = f.sameAs.split('\n').map((l) => l.trim()).filter(Boolean).find((l) => !/^https?:\/\//i.test(l));
    if (bad) err.sameAs = `"${bad}" must start with https://`;
    return err;
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const err = validate();
    setErrors(err);
    if (Object.keys(err).length) {
      addToast('Please fix the highlighted fields.', 'error');
      return;
    }
    const prevOrg = currentSite.settings?.organization || {};
    const address = Object.fromEntries(ADDRESS_KEYS.map((k) => [k, f[k].trim()]).filter(([, v]) => v));
    const organization = {
      ...prevOrg,
      legalName: f.legalName.trim(),
      telephone: f.telephone.trim(),
      email: f.email.trim(),
      logo: f.logo.trim(),
      sameAs: f.sameAs.split('\n').map((l) => l.trim()).filter(Boolean),
      address
    };
    setSaving(true);
    try {
      await api.patch(`/sites/${currentSite._id}`, {
        name: f.name.trim(),
        settings: {
          maintenanceMode: f.maintenanceMode,
          analyticsId: f.analyticsId.trim(),
          gtmId: f.gtmId.trim(),
          googleSiteVerification: f.googleSiteVerification.trim(),
          organization
        }
      });
      await fetchSites(true);
      addToast('Settings saved.', 'success');
    } catch (err2) {
      addToast(getErrorMessage(err2, 'Could not save the settings.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const text = (id, label, help, extra = {}) => (
    <Field id={id} label={label} help={help} error={errors[id]}>
      <Input id={id} value={f[id]} onChange={set(id)} aria-invalid={Boolean(errors[id])} {...extra} />
    </Field>
  );

  return (
    <form onSubmit={handleSave} className="max-w-3xl space-y-6" noValidate>
      <PageHeader
        title="Website settings"
        description={`General settings for ${currentSite.name}. The details below are shared with Google.`}
        actions={
          <Button type="submit" disabled={saving || !dirty}>
            <Save /> {saving ? 'Saving...' : dirty ? 'Save settings' : 'Saved'}
          </Button>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>General</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {text('name', 'Website name', 'Shown in browser tabs and Google results.')}
          <div className="flex items-start justify-between gap-4 rounded-lg border p-3">
            <div>
              <Label htmlFor="maintenanceMode">Maintenance mode</Label>
              <p className="text-xs text-muted-foreground">Visitors see a &quot;We will be back soon&quot; page instead of the website. Turn it off when you are done.</p>
            </div>
            <Switch id="maintenanceMode" checked={f.maintenanceMode} onCheckedChange={(v) => setF((p) => ({ ...p, maintenanceMode: v }))} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>College details for Google</CardTitle>
          <CardDescription>Google can show these in search results next to the college name. Keep them the same as on your pages.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {text('legalName', 'Official college name', 'The full name Google should use.')}
          <div className="grid gap-4 sm:grid-cols-2">
            {text('telephone', 'Phone number', 'Include the code, for example +91-22-25431119.', { type: 'tel' })}
            {text('email', 'Contact email', 'The public office email.', { type: 'email' })}
          </div>
          {text('streetAddress', 'Street address', 'Building, road and area.')}
          <div className="grid gap-4 sm:grid-cols-2">
            {text('addressLocality', 'Town or city')}
            {text('addressRegion', 'State')}
            {text('postalCode', 'PIN code')}
            {text('addressCountry', 'Country', 'Two letters, for example IN.')}
          </div>
          {text('logo', 'Logo address', 'The web address of the logo picture, for example /assets/logo.png. Copy it from Pictures & Files.')}
          {f.logo && <img src={f.logo} alt="Logo preview" className="h-16 w-auto rounded border bg-white p-1" onError={(e) => (e.currentTarget.style.display = 'none')} />}
          <Field id="sameAs" label="Official pages on other sites" help="One web address per line, for example the college Facebook, Instagram or YouTube page. Google uses them to recognise the college." error={errors.sameAs}>
            <Textarea id="sameAs" rows={4} value={f.sameAs} onChange={set('sameAs')} placeholder="https://www.facebook.com/..." />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Google tools</CardTitle>
          <CardDescription>Optional. Ask the web administrator if you are not sure. Wrong values can stop visit counting.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {text('analyticsId', 'Google Analytics ID', 'Counts visitors. Looks like G-XXXXXXXXXX.', { placeholder: 'G-XXXXXXXXXX' })}
          {text('gtmId', 'Google Tag Manager ID', 'Lets the web administrator add tracking tools. Looks like GTM-XXXXXXX.', { placeholder: 'GTM-XXXXXXX' })}
          {text('googleSiteVerification', 'Google Search Console code', 'Proves to Google that the college owns this website. Paste only the code from Search Console.')}
        </CardContent>
      </Card>
    </form>
  );
}
