export const GA_RE = /^(G-[A-Z0-9]{4,}|UA-\d+-\d+|AW-\d+)$/;
export const GTM_RE = /^GTM-[A-Z0-9]{4,10}$/;
const VERIFY_RE = /^[A-Za-z0-9_-]{20,100}$/;

// Analytics is loaded after the first interaction or, at the latest, this long
// after the window "load" event, so it never competes with first paint / LCP.
export const ANALYTICS_MAX_DELAY_MS = 4000;

export function cleanVerificationToken(raw) {
  let v = String(raw || '').trim();
  const m = v.match(/content\s*=\s*["']([^"']+)["']/i);
  if (m) v = m[1];
  return VERIFY_RE.test(v) ? v : '';
}

/**
 * IDs from settings, falling back to the cloned third-party script list
 * and preserved head tags; each service is returned once.
 */
export function resolveTracking(site) {
  const s = site.settings || {};
  let ga = GA_RE.test(String(s.analyticsId || '').trim()) ? s.analyticsId.trim() : '';
  let gtm = GTM_RE.test(String(s.gtmId || '').trim()) ? s.gtmId.trim() : '';
  for (const t of s.thirdPartyScripts || []) {
    if (t.enabled === false) continue;
    const m = String(t.src || '').match(/[?&]id=([A-Za-z0-9-]+)/);
    if (!m) continue;
    if (!ga && /gtag\/js/.test(t.src) && GA_RE.test(m[1])) ga = m[1];
    if (!gtm && /gtm\.js/.test(t.src) && GTM_RE.test(m[1])) gtm = m[1];
  }
  let verification = cleanVerificationToken(s.googleSiteVerification);
  if (!verification) {
    for (const tag of site.headMeta?.preservedHeadTags || []) {
      if (/name=["']google-site-verification["']/i.test(tag)) {
        verification = cleanVerificationToken(tag);
        if (verification) break;
      }
    }
  }
  const custom = s.customHeadHtml || '';
  if (ga && custom.includes(ga)) ga = '';
  if (gtm && custom.includes(gtm)) gtm = '';
  return { ga, gtm, verification };
}

/** Small inline loader: queues dataLayer calls now, fetches the libraries later. */
export function analyticsHeadScript({ ga, gtm }) {
  if (!ga && !gtm) return '';
  const cfg = JSON.stringify({ ga, gtm }).replace(/</g, '\\u003c');
  return `<script>(function(){var c=${cfg},w=window,d=document,done=false;w.dataLayer=w.dataLayer||[];w.gtag=function(){w.dataLayer.push(arguments)};
if(c.ga){w.gtag('js',new Date());w.gtag('config',c.ga)}
if(c.gtm){w.dataLayer.push({'gtm.start':Date.now(),event:'gtm.js'})}
function add(u){var s=d.createElement('script');s.async=true;s.src=u;d.head.appendChild(s)}
function load(){if(done)return;done=true;
if(c.ga)add('https://www.googletagmanager.com/gtag/js?id='+encodeURIComponent(c.ga));
if(c.gtm)add('https://www.googletagmanager.com/gtm.js?id='+encodeURIComponent(c.gtm))}
['scroll','pointerdown','keydown','touchstart'].forEach(function(e){w.addEventListener(e,load,{once:true,passive:true})});
w.addEventListener('load',function(){setTimeout(load,${ANALYTICS_MAX_DELAY_MS})})})();</script>`;
}

export function gtmNoscript({ gtm }) {
  return gtm
    ? `<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=${gtm}" height="0" width="0" title="Google Tag Manager" style="display:none;visibility:hidden"></iframe></noscript>`
    : '';
}
