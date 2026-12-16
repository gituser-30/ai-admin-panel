// Approximate Google search result. Google cuts titles near 60 and descriptions near 155 characters.
export function SerpPreview({ title, url, description }) {
  const cut = (s, n) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
  return (
    <div className="rounded-lg border bg-white p-3" aria-label="How this page may look in Google">
      <div className="truncate text-xs text-slate-600">{url}</div>
      <div className="text-base leading-snug text-[#1a0dab]">{cut(title, 60)}</div>
      <div className="text-sm text-slate-600">{description ? cut(description, 155) : 'No description yet. Google will pick text from the page.'}</div>
    </div>
  );
}
