import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { Wand2, CheckCircle2, AlertTriangle, ExternalLink, ArrowRight, ShieldCheck } from 'lucide-react';
import { api } from '../api/client';
import { useSiteStore } from '../store/authStore';
import { useToastStore } from '../components/ui/Toast';

export function CloneWizard() {
  const [step, setStep] = useState(1);
  const [url, setUrl] = useState('');
  const [siteName, setSiteName] = useState('');
  const [consent, setConsent] = useState(false);
  const [maxPages, setMaxPages] = useState(30);
  const [depth, setDepth] = useState(3);
  const [respectRobots, setRespectRobots] = useState(true);

  const [jobId, setJobId] = useState(null);
  const [domain, setDomain] = useState('');
  const [progress, setProgress] = useState({ step: 'Starting', percent: 0, message: 'Preparing...' });
  const [logs, setLogs] = useState([]);
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [sliderPos, setSliderPos] = useState(50);

  const fetchSites = useSiteStore((s) => s.fetchSites);
  const addToast = useToastStore((s) => s.addToast);

  useEffect(() => {
    if (!jobId) return;
    const socketUrl = import.meta.env.VITE_SOCKET_URL || '/';
    const socket = io(socketUrl, { withCredentials: true });
    socket.emit('join:job', jobId);

    socket.on('clone:progress', (data) => {
      setProgress({ step: data.step, percent: data.percent, message: data.message });
    });

    socket.on('clone:log', (entry) => {
      setLogs((prev) => [...prev.slice(-80), entry]);
    });

    socket.on('clone:done', async (data) => {
      setDomain(data.domain);
      await fetchSites();
      const res = await api.get(`/clone/${jobId}/report`);
      setReport(res.data.report);
      setStep(4);
      addToast('Website cloned successfully!', 'success');
    });

    socket.on('clone:error', (data) => {
      setError(data.message || 'Cloning failed');
      addToast(data.message || 'Cloning failed', 'error');
    });

    // Polling fallback in case socket misses an event
    const timer = setInterval(async () => {
      try {
        const { data } = await api.get(`/clone/${jobId}`);
        if (data.job) {
          setProgress(data.job.progress);
          if (data.job.status === 'completed') {
            clearInterval(timer);
            await fetchSites();
            setReport(data.job);
            setStep(4);
          } else if (data.job.status === 'failed' || data.job.status === 'cancelled') {
            clearInterval(timer);
            setError(
              data.job.status === 'cancelled'
                ? 'Clone job was cancelled.'
                : data.job.error || 'Cloning failed'
            );
          }
        }
      } catch {
        // ignore poll error
      }
    }, 3000);

    return () => {
      clearInterval(timer);
      socket.disconnect();
    };
  }, [jobId, fetchSites, addToast]);

  const handleStart = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const { data } = await api.post('/clone', {
        url,
        siteName: siteName || undefined,
        consent: true,
        options: { maxPages: Number(maxPages), depth: Number(depth), respectRobots }
      });
      setJobId(data.jobId);
      setDomain(data.domain);
      setStep(3);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Could not start cloning.');
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Clone a Website</h1>
        <p className="text-sm text-slate-500 mt-1">
          Copy an existing website into an easy-to-edit site in minutes.
        </p>
      </div>

      {/* Stepper */}
      <div className="grid grid-cols-4 gap-2">
        {['1. Website Link', '2. Options', '3. Building', '4. Visual Report'].map((label, idx) => (
          <div
            key={label}
            className={`px-3 py-2.5 rounded-xl text-xs font-semibold text-center border ${
              step === idx + 1
                ? 'bg-brand-50 border-brand-200 text-brand-700'
                : step > idx + 1
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : 'bg-white border-slate-200 text-slate-400'
            }`}
          >
            {label}
          </div>
        ))}
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          {error}
        </div>
      )}

      {step === 1 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 md:p-8 space-y-5">
          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-1.5">
              Website Address (URL)
            </label>
            <input
              type="url"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com"
              className="w-full px-4 py-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-1.5">
              Friendly Name (optional)
            </label>
            <input
              type="text"
              value={siteName}
              onChange={(e) => setSiteName(e.target.value)}
              placeholder="My Business Website"
              className="w-full px-4 py-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>

          <label className="flex items-start gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-1 w-4 h-4 rounded text-brand-600"
            />
            <span className="text-sm text-slate-700">
              <strong className="flex items-center gap-1.5 text-slate-900">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                Permission Confirmation
              </strong>
              I confirm that I own this website or have written permission from the owner to clone it.
            </span>
          </label>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={!url || !consent}
              onClick={() => setStep(2)}
              className="inline-flex items-center gap-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white font-semibold px-6 py-3 rounded-xl"
            >
              Next: Options
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <form onSubmit={handleStart} className="bg-white rounded-2xl border border-slate-200 p-6 md:p-8 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                Maximum Pages to Copy
              </label>
              <input
                type="number"
                min={1}
                max={200}
                value={maxPages}
                onChange={(e) => setMaxPages(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                How Deep to Follow Links
              </label>
              <input
                type="number"
                min={1}
                max={8}
                value={depth}
                onChange={(e) => setDepth(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>

          <label className="flex items-center gap-3 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={respectRobots}
              onChange={(e) => setRespectRobots(e.target.checked)}
              className="w-4 h-4 rounded text-brand-600"
            />
            Respect the website&apos;s robots.txt rules (recommended)
          </label>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 font-medium hover:bg-slate-50"
            >
              Back
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-2 bg-brand-600 hover:bg-brand-700 text-white font-semibold px-6 py-3 rounded-xl"
            >
              <Wand2 className="w-4 h-4" />
              Start Cloning Website
            </button>
          </div>
        </form>
      )}

      {step === 3 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 md:p-8 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-900">{progress.step}</h2>
              <p className="text-sm text-slate-500">{progress.message}</p>
            </div>
            <span className="text-xl font-bold text-brand-600">{progress.percent}%</span>
          </div>

          <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-brand-600 transition-all duration-300"
              style={{ width: `${progress.percent}%` }}
            />
          </div>

          <div className="bg-slate-900 text-slate-200 rounded-xl p-4 h-56 overflow-y-auto text-xs font-mono space-y-1">
            {logs.length === 0 && <div className="text-slate-400">Starting clone worker...</div>}
            {logs.map((l, i) => (
              <div key={i} className={l.level === 'warn' ? 'text-amber-300' : 'text-slate-200'}>
                {l.message}
              </div>
            ))}
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={async () => {
                try {
                  await api.post(`/clone/${jobId}/cancel`);
                  setError('Clone job was cancelled.');
                  addToast('Clone job cancelled', 'info');
                } catch {
                  addToast('Could not cancel clone job', 'error');
                }
              }}
              className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-sm font-medium hover:bg-slate-50"
            >
              Cancel Cloning
            </button>
          </div>
        </div>
      )}

      {step === 4 && report && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 md:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="w-8 h-8 text-emerald-500" />
              <div>
                <h2 className="text-xl font-bold text-slate-900">Your Website is Ready!</h2>
                <p className="text-sm text-slate-500">
                  Average visual match:{' '}
                  <strong className="text-slate-900">
                    {report.averageSimilarity != null
                      ? `${(report.averageSimilarity * 100).toFixed(1)}%`
                      : '100%'}
                  </strong>
                </p>
              </div>
            </div>
            <a
              href={`/sites/${domain}/`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 bg-brand-600 hover:bg-brand-700 text-white font-semibold px-5 py-3 rounded-xl"
            >
              Open My Website
              <ExternalLink className="w-4 h-4" />
            </a>
          </div>

          {report.diffReport?.length > 0 && (
            <div className="space-y-4">
              <h3 className="text-sm font-semibold text-slate-800">Visual Match Report</h3>
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                {report.diffReport.map((item, idx) => (
                  <div key={idx} className="p-4 flex items-center justify-between gap-4 bg-white">
                    <div>
                      <div className="font-medium text-slate-900">
                        {item.path} <span className="text-xs text-slate-400">({item.viewport}px)</span>
                      </div>
                      {item.flaggedBlocks?.length > 0 && (
                        <div className="text-xs text-amber-600 flex items-center gap-1 mt-1">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          {item.flaggedBlocks[0].reason}
                        </div>
                      )}
                    </div>
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-semibold ${
                        item.passed ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {(item.similarity * 100).toFixed(1)}% Match
                    </span>
                  </div>
                ))}
              </div>

              {report.diffReport[0]?.originalScreenshot && report.diffReport[0]?.cloneScreenshot && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-600">
                    <span>Before (Original) vs After (Cloned)</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={sliderPos}
                      onChange={(e) => setSliderPos(Number(e.target.value))}
                      className="w-40"
                    />
                  </div>
                  <div className="relative border border-slate-200 rounded-xl overflow-hidden h-80 bg-slate-100">
                    <img
                      src={report.diffReport[0].cloneScreenshot}
                      alt="Cloned"
                      className="w-full h-full object-cover object-top"
                    />
                    <div
                      className="absolute inset-y-0 left-0 overflow-hidden border-r-2 border-brand-600"
                      style={{ width: `${sliderPos}%` }}
                    >
                      <img
                        src={report.diffReport[0].originalScreenshot}
                        alt="Original"
                        className="w-full h-full object-cover object-top max-w-none"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
