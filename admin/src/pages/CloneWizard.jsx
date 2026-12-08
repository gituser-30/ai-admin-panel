import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import {
  Wand2,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  Globe,
  Sliders,
  Layers,
  Tag,
  Check
} from 'lucide-react';
import { api } from '../api/client';
import { useSiteStore } from '../store/authStore';
import { useToastStore } from '../components/ui/Toast';

const STEPS = [
  { num: 1, label: 'Website Link' },
  { num: 2, label: 'Options' },
  { num: 3, label: 'Building' },
  { num: 4, label: 'Visual Report' }
];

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
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-100 text-[#2563EB] flex items-center justify-center shrink-0 shadow-sm">
            <Wand2 className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-[#1E293B]">
              Clone a Website
            </h1>
            <p className="text-sm text-[#64748B] mt-0.5">
              Import an existing website into an easy-to-edit CMS in minutes.
            </p>
          </div>
        </div>
      </div>

      {/* Stepper */}
      <div className="bg-white rounded-2xl border border-[#E2E8F0] p-3 shadow-sm">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {STEPS.map((s) => {
            const isActive = step === s.num;
            const isDone = step > s.num;
            return (
              <div
                key={s.num}
                className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold border transition-all duration-200 ${
                  isActive
                    ? 'bg-[#2563EB] border-[#2563EB] text-white shadow-sm'
                    : isDone
                      ? 'bg-emerald-50 border-emerald-200 text-[#16A34A]'
                      : 'bg-slate-50 border-[#E2E8F0] text-[#64748B]'
                }`}
              >
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${
                    isActive
                      ? 'bg-white/20 text-white'
                      : isDone
                        ? 'bg-[#16A34A] text-white'
                        : 'bg-white border border-[#E2E8F0] text-[#64748B]'
                  }`}
                >
                  {isDone ? <Check className="w-3 h-3" /> : s.num}
                </span>
                <span className="truncate">{s.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-[#DC2626] text-sm font-medium">
          {error}
        </div>
      )}

      {step === 1 && (
        <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-6 md:p-8 space-y-6">
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#64748B] mb-2">
                Website Address (URL)
              </label>
              <div className="relative">
                <Globe className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="url"
                  required
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://www.nktt.edu.in"
                  className="w-full pl-10 pr-4 py-3 rounded-xl border border-[#E2E8F0] text-sm text-[#1E293B] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB] transition-all"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#64748B] mb-2">
                Friendly Name <span className="font-normal normal-case text-slate-400">(optional)</span>
              </label>
              <div className="relative">
                <Tag className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={siteName}
                  onChange={(e) => setSiteName(e.target.value)}
                  placeholder="e.g. NKTT College Official Website"
                  className="w-full pl-10 pr-4 py-3 rounded-xl border border-[#E2E8F0] text-sm text-[#1E293B] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB] transition-all"
                />
              </div>
            </div>
          </div>

          <label className="flex items-start gap-3.5 p-4 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0] hover:border-slate-300 cursor-pointer transition-colors">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-1 w-4 h-4 rounded text-[#2563EB] focus:ring-[#2563EB]"
            />
            <span className="text-sm text-[#64748B]">
              <strong className="flex items-center gap-1.5 text-[#1E293B] mb-0.5">
                <ShieldCheck className="w-4 h-4 text-[#16A34A]" />
                Permission Confirmation
              </strong>
              I confirm that I own this website or have written permission from the owner to clone it.
            </span>
          </label>

          <div className="flex justify-end pt-2 border-t border-[#E2E8F0]">
            <button
              type="button"
              disabled={!url || !consent}
              onClick={() => setStep(2)}
              className="group inline-flex items-center gap-2 bg-[#2563EB] hover:bg-blue-700 disabled:opacity-50 hover:-translate-y-0.5 active:translate-y-0 text-white font-semibold px-6 py-3 rounded-xl shadow-sm transition-all duration-200"
            >
              Next: Options
              <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <form
          onSubmit={handleStart}
          className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-6 md:p-8 space-y-6"
        >
          <div className="flex items-center gap-2 text-sm font-bold text-[#1E293B]">
            <Sliders className="w-4 h-4 text-[#2563EB]" />
            Crawl &amp; Capture Settings
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0] space-y-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-[#64748B]">
                Maximum Pages to Copy
              </label>
              <input
                type="number"
                min={1}
                max={200}
                value={maxPages}
                onChange={(e) => setMaxPages(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] bg-white text-sm font-semibold text-[#1E293B] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
              />
              <p className="text-[11px] text-[#64748B]">Recommended: 30–100 pages</p>
            </div>
            <div className="p-4 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0] space-y-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-[#64748B]">
                How Deep to Follow Links
              </label>
              <input
                type="number"
                min={1}
                max={8}
                value={depth}
                onChange={(e) => setDepth(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] bg-white text-sm font-semibold text-[#1E293B] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
              />
              <p className="text-[11px] text-[#64748B]">Levels from the homepage (1–8)</p>
            </div>
          </div>

          <label className="flex items-center gap-3 p-4 rounded-xl border border-[#E2E8F0] hover:bg-slate-50 text-sm text-[#1E293B] cursor-pointer transition-colors">
            <input
              type="checkbox"
              checked={respectRobots}
              onChange={(e) => setRespectRobots(e.target.checked)}
              className="w-4 h-4 rounded text-[#2563EB]"
            />
            <span>Respect the website&apos;s robots.txt rules (recommended)</span>
          </label>

          <div className="flex items-center justify-between pt-3 border-t border-[#E2E8F0]">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#E2E8F0] text-[#1E293B] text-sm font-medium hover:bg-slate-50 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-2 bg-[#2563EB] hover:bg-blue-700 hover:-translate-y-0.5 active:translate-y-0 text-white font-semibold px-6 py-3 rounded-xl shadow-sm transition-all duration-200"
            >
              <Wand2 className="w-4 h-4" />
              Start Cloning Website
            </button>
          </div>
        </form>
      )}

      {step === 3 && (
        <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-6 md:p-8 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-[#1E293B]">{progress.step}</h2>
              <p className="text-sm text-[#64748B]">{progress.message}</p>
            </div>
            <span className="text-2xl font-extrabold text-[#2563EB]">{progress.percent}%</span>
          </div>

          <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#2563EB] rounded-full transition-all duration-300"
              style={{ width: `${progress.percent}%` }}
            />
          </div>

          <div className="bg-[#17365D] text-slate-200 rounded-xl p-4 h-56 overflow-y-auto text-xs font-mono space-y-1.5">
            {logs.length === 0 && <div className="text-slate-300">Starting clone worker...</div>}
            {logs.map((l, i) => (
              <div key={i} className={l.level === 'warn' ? 'text-amber-300' : 'text-slate-100'}>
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
              className="px-4 py-2 rounded-xl border border-[#E2E8F0] text-[#1E293B] text-sm font-medium hover:bg-slate-50 transition-colors"
            >
              Cancel Cloning
            </button>
          </div>
        </div>
      )}

      {step === 4 && report && (
        <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-6 md:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-[#16A34A] flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-[#1E293B]">Your Website is Ready!</h2>
                <p className="text-sm text-[#64748B]">
                  Average visual match:{' '}
                  <strong className="text-[#1E293B]">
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
              className="inline-flex items-center gap-2 bg-[#2563EB] hover:bg-blue-700 hover:-translate-y-0.5 text-white font-semibold px-5 py-3 rounded-xl shadow-sm transition-all duration-200"
            >
              Open My Website
              <ExternalLink className="w-4 h-4" />
            </a>
          </div>

          {report.diffReport?.length > 0 && (
            <div className="space-y-4">
              <h3 className="text-sm font-bold text-[#1E293B] flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#17365D]" />
                Visual Match Report
              </h3>
              <div className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-xl overflow-hidden">
                {report.diffReport.map((item, idx) => (
                  <div key={idx} className="p-4 flex items-center justify-between gap-4 bg-white">
                    <div>
                      <div className="font-medium text-[#1E293B]">
                        {item.path} <span className="text-xs text-[#64748B]">({item.viewport}px)</span>
                      </div>
                      {item.flaggedBlocks?.length > 0 && (
                        <div className="text-xs text-[#D97706] flex items-center gap-1 mt-1">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          {item.flaggedBlocks[0].reason}
                        </div>
                      )}
                    </div>
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-semibold ${
                        item.passed ? 'bg-emerald-50 text-[#16A34A]' : 'bg-amber-50 text-[#D97706]'
                      }`}
                    >
                      {(item.similarity * 100).toFixed(1)}% Match
                    </span>
                  </div>
                ))}
              </div>

              {report.diffReport[0]?.originalScreenshot && report.diffReport[0]?.cloneScreenshot && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-medium text-[#64748B]">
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
                  <div className="relative border border-[#E2E8F0] rounded-xl overflow-hidden h-80 bg-slate-100">
                    <img
                      src={report.diffReport[0].cloneScreenshot}
                      alt="Cloned"
                      className="w-full h-full object-cover object-top"
                    />
                    <div
                      className="absolute inset-y-0 left-0 overflow-hidden border-r-2 border-[#2563EB]"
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
