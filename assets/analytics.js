/* McMillan Tendering: one consent-aware measurement owner on every public page. */
(function () {
  'use strict';
  if (window.mcmAnalytics) return;

  const GA_ID = 'G-4LCSVXLF1W';
  const ADS_ID = 'AW-18147235295';
  const UET_ID = '343258697';
  const CONSENT_KEY = 'mcm_privacy_v1';
  const SERVICES = ['ai-enabled-tendering', 'bid-tender-production-services',
    'tendering-process-improvement', 'win-strategy-formulation'];
  const TOOLS = {
    '/apps/pdf-editor.html': 'droptext_pdf',
    '/apps/submissions-pdf.html': 'submission_pdf',
    '/tools/property-ledger/': 'property_ledger'
  };
  const STORE_IDS = {
    '9NHDHW3V1C5V': 'droptext_pdf',
    '9MX2C6NNVD16': 'submission_pdf',
    '9P37F80DL1KM': 'property_ledger'
  };
  // Only approved, shared campaign labels may reach analytics. No recipient IDs.
  const CAMPAIGNS = {
    utm_source: ['linkedin', 'zoho', 'yahoo'],
    utm_medium: ['social', 'paid_social', 'email'],
    utm_campaign: ['gojiberry_outreach', 'tender_opportunity_outreach',
      'email_signature', 'linkedin_advertising', 'linkedin_organic'],
    utm_content: ['automated_message', 'personalised_message', 'zoho_signature',
      'yahoo_signature', 'website_ad', 'organic_post']
  };
  const PUBLIC_PATHS = ['/', '/index.html', '/my-services.html', '/testimonials.html',
    '/apps.html', '/privacy-policy.html', '/terms-licence.html',
    '/submissions-pdf-terms-licence.html', ...Object.keys(TOOLS)];
  const rawPath = window.location.pathname;
  const path = rawPath === '/tools/property-ledger/index.html' ? '/tools/property-ledger/' : rawPath;
  const excluded = /^\/(auth|archive|big-phils)(\/|$)/.test(path);
  const production = window.location.protocol === 'https:' &&
    ['mcmillantendering.com.au', 'www.mcmillantendering.com.au'].includes(window.location.hostname);
  const localDebug = ['localhost', '127.0.0.1'].includes(window.location.hostname) &&
    new URLSearchParams(window.location.search).get('analytics_debug') === '1';
  const measurable = !excluded && (production || localDebug);
  const pagePath = PUBLIC_PATHS.includes(path) ? (path === '/index.html' ? '/' : path) : '/404.html';
  const privacySignal = navigator.globalPrivacyControl === true || navigator.doNotTrack === '1' ||
    window.doNotTrack === '1';

  let consent = { analytics: false, advertising: false };
  try {
    const stored = JSON.parse(window.localStorage.getItem(CONSENT_KEY));
    if (stored && stored.version === 1 && typeof stored.analytics === 'boolean' &&
        typeof stored.advertising === 'boolean' && Date.now() - stored.savedAt < 180 * 86400000) {
      consent = { analytics: stored.analytics, advertising: stored.advertising };
    }
  } catch (_) { /* Storage restrictions leave optional tracking off. */ }
  if (privacySignal) consent = { analytics: false, advertising: false };

  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  let googleLoaded = false;
  let analyticsStarted = false;
  let adsStarted = false;
  let uetStarted = false;
  const sentViews = new Set();

  function safeLocation() {
    const url = new URL('https://mcmillantendering.com.au' + pagePath);
    const original = new URLSearchParams(window.location.search);
    for (const [key, allowed] of Object.entries(CAMPAIGNS)) {
      if (allowed.includes(original.get(key))) url.searchParams.set(key, original.get(key));
    }
    return url.href;
  }

  function safeReferrer() {
    try {
      const url = new URL(document.referrer);
      // Retain the referring site for attribution, without query strings, paths or fragments.
      return /^https?:$/.test(url.protocol) ? url.origin + '/' : '';
    } catch (_) { return ''; }
  }

  function googleConsent(command) {
    window.gtag('consent', command, {
      analytics_storage: consent.analytics ? 'granted' : 'denied',
      ad_storage: consent.advertising ? 'granted' : 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied'
    });
  }

  // Defaults precede any vendor script or config. Tags are blocked until opt-in.
  window.gtag('consent', 'default', {
    analytics_storage: 'denied', ad_storage: 'denied',
    ad_user_data: 'denied', ad_personalization: 'denied'
  });
  window.gtag('set', 'ads_data_redaction', true);
  // Explicit empty user_data overrides automatic customer-data enrichment.
  window.gtag('set', 'user_data', {});
  window.gtag('set', 'allow_google_signals', false);
  window.gtag('set', 'allow_ad_personalization_signals', false);
  window['ga-disable-' + GA_ID] = !consent.analytics;

  function loadScript(id, src) {
    if (!production || document.getElementById(id)) return;
    const script = document.createElement('script');
    script.id = id;
    script.async = true;
    script.src = src;
    document.head.appendChild(script);
  }

  function loadGoogle() {
    if (googleLoaded) return;
    googleLoaded = true;
    window.gtag('js', new Date());
    loadScript('mcm-google-tag', 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID);
  }

  function event(name, params) {
    if (!measurable || !consent.analytics || !analyticsStarted) return;
    window.gtag('event', name, Object.assign({
      send_to: GA_ID, page_location: safeLocation(), page_referrer: safeReferrer(),
      page_path: pagePath, transport_type: 'beacon', user_data: {}
    }, params, localDebug ? { debug_mode: true } : {}));
  }

  function viewOnce(name, value) {
    const key = name + ':' + value;
    if (!consent.analytics || sentViews.has(key)) return;
    event(name, name === 'view_service' ? { service_name: value } : { tool_name: value });
    sentViews.add(key);
  }

  function advertisingUrlIsSafe() {
    // Advertising pixels can read the real address: suppress them for unknown URL data.
    if (!PUBLIC_PATHS.includes(path) || window.location.hash &&
        !['home', 'about', 'contact', 'services', 'ai-trust-heading', ...SERVICES]
          .includes(window.location.hash.slice(1))) return false;
    const query = new URLSearchParams(window.location.search);
    for (const [key, value] of query) {
      if (CAMPAIGNS[key] && CAMPAIGNS[key].includes(value)) continue;
      if (['gclid', 'msclkid', 'gbraid', 'wbraid'].includes(key) && /^[A-Za-z0-9_-]{1,256}$/.test(value)) continue;
      return false;
    }
    return true;
  }

  function applyConsent() {
    window['ga-disable-' + GA_ID] = !consent.analytics;
    if (!measurable) return;
    googleConsent('update');
    if (consent.analytics && !analyticsStarted) {
      analyticsStarted = true;
      loadGoogle();
      // This config is the sole page_view owner. Never send a manual page_view.
      window.gtag('config', GA_ID, {
        page_location: safeLocation(), page_referrer: safeReferrer(),
        page_title: pagePath === '/404.html' ? 'Page Not Found | McMillan Tendering' : document.title,
        user_data: {},
        allow_google_signals: false, allow_ad_personalization_signals: false,
        ...(localDebug ? { debug_mode: true } : {})
      });
      if (TOOLS[path]) viewOnce('view_tool', TOOLS[path]);
      scheduleVisibleServices();
    }
    if (consent.advertising && advertisingUrlIsSafe()) {
      if (path === '/apps/submissions-pdf.html' && !adsStarted) {
        adsStarted = true;
        loadGoogle();
        window.gtag('config', ADS_ID, { send_page_view: false,
          user_data: {},
          page_location: safeLocation(), page_referrer: safeReferrer(),
          allow_ad_personalization_signals: false });
      }
      if (!uetStarted) {
        uetStarted = true;
        window.uetq = window.uetq || [];
        window.uetq.push('consent', 'default', { ad_storage: 'denied' });
        window.uetq.push('consent', 'update', { ad_storage: 'granted' });
        loadScript('mcm-uet-tag', 'https://bat.bing.net/bat.js');
        const script = document.getElementById('mcm-uet-tag');
        if (script) script.onload = function () {
          const queued = window.uetq;
          window.uetq = new window.UET({ ti: UET_ID, q: queued, enableAutoSpaTracking: false });
          if (consent.advertising) window.uetq.push('pageLoad');
        };
      } else {
        window.uetq.push('consent', 'update', { ad_storage: 'granted' });
      }
    }
  }

  function clearTrackingCookies() {
    const names = document.cookie.split(';').map(part => part.trim().split('=')[0])
      .filter(name => !consent.analytics && /^(_ga(?:_|$)|_gid$|_gat)/.test(name) ||
        !consent.advertising && /^(_gcl_|_uet)/.test(name));
    for (const name of names) {
      for (const domain of ['', '; domain=' + window.location.hostname, '; domain=.mcmillantendering.com.au']) {
        document.cookie = name + '=; Max-Age=0; path=/' + domain + '; SameSite=Lax';
      }
    }
  }

  function setConsent(analytics, advertising) {
    const previous = consent;
    consent = { analytics: !privacySignal && analytics === true, advertising: !privacySignal && advertising === true };
    try {
      window.localStorage.setItem(CONSENT_KEY, JSON.stringify({ ...consent, version: 1, savedAt: Date.now() }));
    } catch (_) { /* The selection still applies for this page. */ }
    const revoked = previous.analytics && !consent.analytics || previous.advertising && !consent.advertising;
    if (revoked) {
      window['ga-disable-' + GA_ID] = !consent.analytics;
      googleConsent('update');
      if (window.uetq) window.uetq.push('consent', 'update', { ad_storage: consent.advertising ? 'granted' : 'denied' });
      clearTrackingCookies();
      // A reload unloads vendor listeners so denial sends no further pings.
      window.location.reload();
      return;
    }
    applyConsent();
  }

  const visibleServices = new Set();
  const serviceTimers = new Map();
  function scheduleVisibleServices() {
    if (!consent.analytics || document.visibilityState === 'hidden') return;
    for (const service of visibleServices) {
      if (serviceTimers.has(service) || sentViews.has('view_service:' + service)) continue;
      serviceTimers.set(service, window.setTimeout(function () {
        serviceTimers.delete(service);
        if (visibleServices.has(service) && document.visibilityState !== 'hidden') viewOnce('view_service', service);
      }, 1000));
    }
  }

  function bindServiceViews() {
    if (path !== '/my-services.html') return;
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(function (entries) {
        for (const entry of entries) {
          const service = entry.target.dataset.analyticsService;
          if (entry.isIntersecting && entry.intersectionRatio >= 0.5) visibleServices.add(service);
          else {
            visibleServices.delete(service);
            window.clearTimeout(serviceTimers.get(service));
            serviceTimers.delete(service);
          }
        }
        scheduleVisibleServices();
      }, { threshold: [0, 0.5] });
      for (const service of SERVICES) {
        const section = document.getElementById(service);
        const heading = section && section.querySelector('h2');
        if (heading) {
          heading.dataset.analyticsService = service;
          observer.observe(heading);
        }
      }
      document.addEventListener('visibilitychange', function () {
        for (const timer of serviceTimers.values()) window.clearTimeout(timer);
        serviceTimers.clear();
        scheduleVisibleServices();
      });
    } else {
      const trackHash = function () {
        visibleServices.clear();
        const service = window.location.hash.slice(1);
        if (SERVICES.includes(service)) visibleServices.add(service);
        scheduleVisibleServices();
      };
      window.addEventListener('hashchange', trackHash);
      trackHash();
    }
  }

  function bindLinks() {
    document.addEventListener('click', function (click) {
      if (!(click.target instanceof Element)) return;
      const link = click.target.closest('a[href]');
      if (!link || click.defaultPrevented || click.button > 0) return;
      const url = new URL(link.href, window.location.href);
      if (url.protocol === 'mailto:' || url.protocol === 'tel:') {
        event(url.protocol === 'mailto:' ? 'email_click' : 'phone_click', {
          contact_context: TOOLS[path] ? 'product_support' : 'consulting'
        });
        return;
      }
      if (url.hostname === 'apps.microsoft.com') {
        const storeId = url.pathname.split('/').pop().toUpperCase();
        const tool = STORE_IDS[storeId];
        if (tool) {
          event('tool_store_click', { tool_name: tool, destination: 'microsoft_store' });
          if (consent.advertising && uetStarted && advertisingUrlIsSafe()) {
            window.uetq.push('event', 'store_button_click', { event_category: tool, event_label: 'microsoft_store' });
          }
        }
        return;
      }
      if (url.origin !== window.location.origin) return;
      if (TOOLS[url.pathname]) event('select_tool', { tool_name: TOOLS[url.pathname] });
      // Opt-in hook for a future published capability statement. Never send filenames or link text.
      if (link.hasAttribute('data-capability-statement') && /\.pdf$/i.test(url.pathname)) {
        event('capability_download', { asset_name: 'capability_statement' });
      }
    });
  }

  function bindContactForm() {
    const form = document.getElementById('contact-form');
    if (!form || !window.fetch || !window.FormData) return; // Native POST fallback.
    const status = document.getElementById('contact-form-status');
    const button = form.querySelector('button[type="submit"]');
    let pending = false;
    form.addEventListener('submit', async function (submit) {
      submit.preventDefault();
      if (pending || !form.reportValidity()) return;
      pending = true;
      button.disabled = true;
      form.setAttribute('aria-busy', 'true');
      status.textContent = 'Sending your message…';
      status.hidden = false;
      const controller = window.AbortController ? new AbortController() : null;
      const timeout = controller ? window.setTimeout(() => controller.abort(), 20000) : null;
      try {
        const response = await window.fetch(form.action, {
          method: 'POST', body: new FormData(form), headers: { Accept: 'application/json' },
          ...(controller ? { signal: controller.signal } : {})
        });
        const result = await response.json();
        if (!response.ok || result.ok !== true) throw new Error('Unconfirmed submission');
        // Only an accepted Formspree response is an enquiry. No field values enter analytics.
        event('generate_lead', { form_id: 'contact_form', lead_type: 'consulting_enquiry' });
        status.textContent = 'Thank you. Your message has been sent.';
        form.reset();
      } catch (_) {
        status.textContent = 'We could not confirm your message was sent. Please try again, or contact Stuart using the details in the Privacy Policy.';
      } finally {
        window.clearTimeout(timeout);
        pending = false;
        button.disabled = false;
        form.removeAttribute('aria-busy');
      }
    });
  }

  function bindPrivacyControls() {
    if (excluded) return;
    const panel = document.createElement('section');
    panel.id = 'mcm-privacy';
    panel.className = 'privacy-controls';
    panel.setAttribute('aria-label', 'Privacy preferences');
    panel.innerHTML = '<strong>Privacy preferences</strong><p>Allow optional analytics to help us improve our website and marketing. Advertising measurement is optional too. Your choice does not affect enquiries or access to the site. <a href="/privacy-policy.html">Privacy Policy</a></p>' +
      '<div class="privacy-actions"><button type="button" data-privacy="essential">Essential only</button>' +
      '<button type="button" data-privacy="analytics">Allow analytics</button>' +
      '<button type="button" data-privacy="all">Allow analytics &amp; advertising</button></div>';
    let hasChoice = false;
    try {
      const stored = JSON.parse(window.localStorage.getItem(CONSENT_KEY));
      hasChoice = stored && stored.version === 1 && typeof stored.analytics === 'boolean' &&
        typeof stored.advertising === 'boolean' && Date.now() - stored.savedAt < 180 * 86400000;
    } catch (_) {}
    panel.hidden = !!hasChoice || privacySignal;
    if (privacySignal) {
      panel.querySelector('p').textContent = 'Your browser sends a privacy signal. Optional analytics and advertising measurement stay off. Enquiries and website access remain available.';
      panel.querySelectorAll('button:not([data-privacy="essential"])').forEach(button => { button.disabled = true; });
    }
    panel.addEventListener('click', function (click) {
      const choice = click.target.closest('button[data-privacy]');
      if (!choice) return;
      const value = choice.dataset.privacy;
      setConsent(value !== 'essential', value === 'all');
      panel.hidden = true;
      if (preferencesButton) preferencesButton.focus();
    });
    document.body.appendChild(panel);
    const preferencesButton = document.createElement('button');
    preferencesButton.type = 'button';
    preferencesButton.className = 'privacy-settings-link';
    preferencesButton.textContent = 'Privacy preferences';
    preferencesButton.addEventListener('click', openPreferences);
    (document.querySelector('footer.footer') || document.body).appendChild(preferencesButton);
  }

  function openPreferences() {
    const panel = document.getElementById('mcm-privacy');
    if (!panel) return;
    panel.hidden = false;
    const description = panel.querySelector('p');
    description.textContent = (privacySignal ? 'Your browser sends a privacy signal, so optional tracking stays off. ' : '') +
      'Current choice: analytics ' + (consent.analytics ? 'allowed' : 'off') +
      ', advertising measurement ' + (consent.advertising ? 'allowed' : 'off') +
      '. Choose your preferences. Enquiries and website access work with either choice.';
    panel.querySelector('button').focus();
  }

  window.mcmAnalytics = Object.freeze({ openPreferences, getConsent: () => ({ ...consent }) });
  bindPrivacyControls();
  bindContactForm();
  bindLinks();
  bindServiceViews();
  applyConsent();
}());
