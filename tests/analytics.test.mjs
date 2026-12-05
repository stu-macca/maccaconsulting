import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, relative } from 'node:path';
import vm from 'node:vm';
import { parseHTML } from 'linkedom';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = readFileSync(join(root, 'assets/analytics.js'), 'utf8');
const ga = 'G-4LCSVXLF1W';
const choice = (analytics = true, advertising = false) => ({
  analytics, advertising, version: 1, savedAt: Date.now()
});
const pages = ['index.html', 'my-services.html', 'testimonials.html', 'apps.html',
  'apps/pdf-editor.html', 'apps/submissions-pdf.html', 'tools/property-ledger/index.html',
  'privacy-policy.html', 'terms-licence.html', 'submissions-pdf-terms-licence.html', '404.html'];

test('site pages use the homepage navigation labels, order and destinations at both menu sizes', () => {
  const sectionLinks = (file, selector) => {
    const { document } = parseHTML(readFileSync(join(root, file), 'utf8'));
    return [...document.querySelectorAll('nav[aria-label="Main navigation"] ' + selector)]
      .map(a => [a.textContent.trim(), a.getAttribute('href')]);
  };
  const expected = sectionLinks('index.html', '.nav-right a');
  assert.equal(expected.length, 6);
  const retired = ['forgot-password', 'reset-password', 'set-password'].map(name => 'auth/' + name + '/index.html');
  for (const page of [...pages, ...retired]) {
    for (const menu of ['.nav-right a', '.compact-menu a']) {
      assert.deepEqual(sectionLinks(page, menu), expected, page + ' ' + menu);
    }
  }
});

test('both capability statement download URLs serve identical PDF bytes', () => {
  const company = readFileSync(join(root, 'downloads/mcmillan-tendering-capability-statement.pdf'));
  const legacy = readFileSync(join(root, 'downloads/stuart-mcmillan-capability-statement.pdf'));
  assert.equal(company.toString('ascii', 0, 5), '%PDF-');
  assert.deepEqual(legacy, company);
});

function setup(options = {}) {
  const file = options.file || 'index.html';
  const { document, window: dom } = parseHTML(readFileSync(join(root, file), 'utf8'));
  const route = file === 'index.html' ? '/' : '/' + file.replace(/\/index\.html$/, '/');
  const address = new URL(options.url || 'https://mcmillantendering.com.au' + route);
  const storage = new Map();
  if (options.saved) storage.set('mcm_privacy_v1', JSON.stringify(options.saved));
  const timers = new Map();
  const observers = [];
  const requests = [];
  const cookies = [];
  let nextTimer = 0;
  let reloads = 0;
  let resets = 0;
  Object.defineProperty(document, 'referrer', { value: options.referrer || '' });
  Object.defineProperty(document, 'visibilityState', { value: 'visible', writable: true });
  Object.defineProperty(document, 'cookie', { get: () => '_ga=123; _ga_4LCSVXLF1W=456; _uetvid=789; essential=ok',
    set: value => { cookies.push(value); } });
  dom.HTMLElement.prototype.focus = function () {};
  const form = document.getElementById('contact-form');
  if (form) {
    form.action = form.getAttribute('action');
    form.reportValidity = () => options.valid !== false;
    form.reset = () => { resets++; };
    form.querySelector('[name="name"]').value = 'PERSONAL_NAME_TEST';
    form.querySelector('[name="email"]').value = 'private@example.test';
    form.querySelector('[name="message"]').value = 'CONFIDENTIAL_MESSAGE_TEST';
  }
  class TestFormData {
    constructor(target) {
      this.values = [...target.querySelectorAll('input,textarea')].map(input => [input.name, input.value]);
    }
  }
  const window = {
    location: { href: address.href, protocol: address.protocol, hostname: address.hostname,
      pathname: address.pathname, hash: address.hash, search: address.search, origin: address.origin,
      reload: () => { reloads++; } },
    localStorage: {
      getItem: key => { if (options.storageBlocked) throw Error('blocked'); return storage.get(key) || null; },
      setItem: (key, value) => { if (options.storageBlocked) throw Error('blocked'); storage.set(key, value); }
    },
    fetch: options.noFetch ? undefined : async (...args) => {
      requests.push(args);
      if (options.fetch) return options.fetch(...args);
      return { ok: true, json: async () => ({ ok: true }) };
    },
    FormData: TestFormData,
    setTimeout: (callback, delay) => { const id = ++nextTimer; timers.set(id, { callback, delay }); return id; },
    clearTimeout: id => { timers.delete(id); },
    addEventListener: dom.addEventListener.bind(dom),
    IntersectionObserver: class {
      constructor(callback) { this.callback = callback; this.targets = []; observers.push(this); }
      observe(target) { this.targets.push(target); }
    }
  };
  const context = vm.createContext({ window, document, navigator: options.navigator || {},
    URL, URLSearchParams, Element: dom.Element, FormData: TestFormData,
    IntersectionObserver: window.IntersectionObserver });
  const run = () => vm.runInContext(source, context);
  run();
  const click = (element, extra = {}) => {
    const e = new dom.Event('click', { bubbles: true, cancelable: true });
    Object.assign(e, { button: 0 }, extra);
    element.dispatchEvent(e);
    return e;
  };
  const approve = (value = 'analytics') => click(document.querySelector(`[data-privacy="${value}"]`));
  const events = name => (window.dataLayer || []).map(args => Array.from(args))
    .filter(args => args[0] === 'event' && (!name || args[1] === name));
  const configs = () => (window.dataLayer || []).map(args => Array.from(args))
    .filter(args => args[0] === 'config' && args[1] === ga);
  const link = (href, attributes = {}) => {
    const anchor = document.createElement('a');
    anchor.href = href;
    for (const [key, value] of Object.entries(attributes)) anchor.setAttribute(key, value);
    document.body.appendChild(anchor);
    return anchor;
  };
  const settle = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
  const submit = async () => { form.dispatchEvent(new dom.Event('submit', { bubbles: true, cancelable: true })); await settle(); };
  const advance = (max = 1000) => {
    for (const [id, timer] of [...timers]) if (timer.delay <= max) { timers.delete(id); timer.callback(); }
  };
  return { window, document, run, click, approve, events, configs, link, submit, settle,
    observers, advance, requests, storage, cookies, form, reloads: () => reloads, resets: () => resets };
}

test('every public HTML page has one shared controller; sensitive and archived pages have no trackers', () => {
  for (const file of pages) {
    const html = readFileSync(join(root, file), 'utf8');
    assert.equal(html.split('src="/assets/analytics.js"').length - 1, 1, file);
    assert.equal(html.includes('googletagmanager.com'), false, file);
    assert.equal(html.includes('bat.bing.net'), false, file);
    assert.equal(html.includes('gtagSendEvent'), false, file);
    const { document } = parseHTML(html);
    for (const script of document.querySelectorAll('script:not([src])')) {
      if (script.type !== 'application/ld+json') new vm.Script(script.textContent);
    }
  }
  function walk(folder) {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const file = join(folder, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (file.endsWith('.html')) {
        const html = readFileSync(file, 'utf8');
        assert.doesNotMatch(html, /googletagmanager\.com|bat\.bing\.net|src="\/assets\/analytics\.js"/, relative(root, file));
      }
    }
  }
  walk(join(root, 'auth'));
  walk(join(root, 'archive'));
});

test('no optional scripts, page views or clicks before consent; one config after acceptance', () => {
  const s = setup();
  assert.equal(s.document.querySelectorAll('script[src*="googletagmanager"],script[src*="bat.bing"]').length, 0);
  assert.equal(s.configs().length, 0);
  s.click(s.link('mailto:private@example.test'));
  assert.equal(s.events().length, 0);
  s.approve();
  s.approve();
  s.run();
  assert.equal(s.configs().length, 1);
  assert.equal(s.events('page_view').length, 0);
  assert.equal(s.document.querySelectorAll('#mcm-google-tag').length, 1);
  assert.equal(s.document.querySelectorAll('#mcm-uet-tag').length, 0);
});

for (const file of pages) {
  test(`exactly one GA4 initialization after consent on ${file}`, () => {
    const s = setup({ file, saved: choice() });
    assert.equal(s.configs().length, 1);
    assert.equal(s.events('page_view').length, 0);
    assert.equal(s.document.querySelectorAll('#mcm-google-tag').length, 1);
    s.run();
    assert.equal(s.configs().length, 1);
  });
}

test('old, invalid and unavailable consent storage fails closed', () => {
  for (const options of [
    { saved: { ...choice(), savedAt: 0 } },
    { saved: { ...choice(), version: 0 } },
    { saved: { ...choice(), analytics: 'true' } },
    { saved: { ...choice(), savedAt: 'invalid' } },
    { storageBlocked: true }
  ]) assert.equal(setup(options).configs().length, 0);
});

test('GPC and Do Not Track override even a stored acceptance', () => {
  for (const navigator of [{ globalPrivacyControl: true }, { doNotTrack: '1' }]) {
    const s = setup({ saved: choice(true, true), navigator });
    s.approve('all');
    assert.equal(s.configs().length, 0);
    assert.equal(s.document.getElementById('mcm-uet-tag'), null);
  }
});

test('essential-only choice persists and does not affect contact delivery', async () => {
  const s = setup();
  s.approve('essential');
  await s.submit();
  assert.equal(s.requests.length, 1);
  assert.equal(s.resets(), 1);
  assert.equal(s.events().length, 0);
  assert.equal(JSON.parse(s.storage.get('mcm_privacy_v1')).analytics, false);
});

test('confirmed contact success produces one lead without personal values', async () => {
  let finish;
  const s = setup({ saved: choice(), fetch: () => new Promise(resolve => { finish = resolve; }) });
  const first = s.submit();
  await s.submit();
  assert.equal(s.requests.length, 1);
  assert.equal(s.events('generate_lead').length, 0);
  assert.equal(s.form.querySelector('button').disabled, true);
  finish({ ok: true, json: async () => ({ ok: true }) });
  await first;
  await s.settle();
  assert.equal(s.events('generate_lead').length, 1);
  assert.equal(s.resets(), 1);
  assert.equal(s.form.querySelector('button').disabled, false);
  assert.doesNotMatch(JSON.stringify(s.window.dataLayer), /PERSONAL_NAME|private@|CONFIDENTIAL_MESSAGE/);
  assert.equal(s.requests[0][0], 'https://formspree.io/f/mleqqzyd');
});

test('invalid forms never submit or generate leads', async () => {
  const s = setup({ valid: false, saved: choice() });
  await s.submit();
  assert.equal(s.requests.length, 0);
  assert.equal(s.events('generate_lead').length, 0);
});

test('server errors, unconfirmed success, unreadable JSON and network errors are not enquiries', async () => {
  for (const fetch of [
    async () => ({ ok: false, json: async () => ({ errors: ['validation'] }) }),
    async () => ({ ok: true, json: async () => ({ ok: false }) }),
    async () => ({ ok: true, json: async () => ({}) }),
    async () => ({ ok: true, json: async () => { throw Error('bad json'); } }),
    async () => { throw Error('network'); }
  ]) {
    const s = setup({ saved: choice(), fetch });
    await s.submit();
    assert.equal(s.events('generate_lead').length, 0);
    assert.equal(s.resets(), 0);
    assert.equal(s.form.querySelector('button').disabled, false);
    assert.match(s.document.getElementById('contact-form-status').textContent, /could not confirm/);
  }
});

test('native contact POST is preserved without fetch support', () => {
  const s = setup({ noFetch: true });
  const e = new (parseHTML('').window.Event)('submit', { cancelable: true });
  s.form.dispatchEvent(e);
  assert.equal(e.defaultPrevented, false);
});

test('email and phone intent exclude addresses, phone numbers and email subject/body', () => {
  const s = setup({ saved: choice() });
  assert.equal(s.click(s.link('mailto:private@example.test?subject=CONFIDENTIAL&body=PERSONAL')).defaultPrevented, false);
  assert.equal(s.click(s.link('tel:+61400123456')).defaultPrevented, false);
  assert.equal(s.events('email_click').length, 1);
  assert.equal(s.events('phone_click').length, 1);
  assert.doesNotMatch(JSON.stringify(s.window.dataLayer), /private@|61400123456|CONFIDENTIAL|PERSONAL/);
});

test('store links keep normal navigation and produce one safe interest event, never a purchase', () => {
  const s = setup({ file: 'apps/submissions-pdf.html', saved: choice() });
  const store = s.document.querySelector('a[href*="apps.microsoft.com"]');
  assert.equal(s.click(store).defaultPrevented, false);
  assert.equal(s.events('tool_store_click').length, 1);
  assert.equal(s.events('view_tool').length, 1);
  assert.equal(s.events('manual_event_PURCHASE').length, 0);
  assert.equal(s.events('purchase').length, 0);
  assert.equal(s.events('tool_store_click')[0][2].tool_name, 'submission_pdf');
  assert.equal(s.events('tool_store_click')[0][2].send_to, ga);
  assert.equal(s.click(store, { ctrlKey: true }).defaultPrevented, false);
  assert.equal(s.events('tool_store_click').length, 2);
});

test('tool listing clicks and support enquiries have explicit context', () => {
  const s = setup({ saved: choice(), file: 'apps.html' });
  s.click(s.document.querySelector('a[href="/apps/pdf-editor.html"]'));
  assert.equal(s.events('select_tool').length, 1);
  const support = setup({ saved: choice(), file: 'apps/pdf-editor.html' });
  support.click(support.link('mailto:private@example.test'));
  assert.equal(support.events('email_click')[0][2].contact_context, 'product_support');
});

test('capability events require a marked same-origin PDF', () => {
  const s = setup({ saved: choice() });
  s.click(s.link('/example.pdf'));
  s.click(s.link('https://external.example.test/private.pdf', { 'data-capability-statement': '' }));
  assert.equal(s.events('capability_download').length, 0);
  s.click(s.link('/example.pdf?email=private@example.test', { 'data-capability-statement': '' }));
  assert.equal(s.events('capability_download').length, 1);
  assert.doesNotMatch(JSON.stringify(s.events()), /private@|example.pdf/);
});

test('service views require a visible heading for one second, deduplicated per page', () => {
  const s = setup({ file: 'my-services.html', saved: choice() });
  const observer = s.observers[0];
  assert.equal(observer.targets.length, 4);
  const target = observer.targets[0];
  observer.callback([{ target, isIntersecting: true, intersectionRatio: 1 }]);
  assert.equal(s.events('view_service').length, 0);
  s.advance();
  assert.equal(s.events('view_service').length, 1);
  observer.callback([{ target, isIntersecting: false, intersectionRatio: 0 }]);
  observer.callback([{ target, isIntersecting: true, intersectionRatio: 1 }]);
  s.advance();
  assert.equal(s.events('view_service').length, 1);
  observer.callback([{ target: observer.targets[1], isIntersecting: true, intersectionRatio: 1 }]);
  observer.callback([{ target: observer.targets[1], isIntersecting: false, intersectionRatio: 0 }]);
  s.advance();
  assert.equal(s.events('view_service').length, 1);
});

test('a hidden tab does not accumulate service views', () => {
  const s = setup({ file: 'my-services.html', saved: choice() });
  const observer = s.observers[0];
  observer.callback([{ target: observer.targets[0], isIntersecting: true, intersectionRatio: 1 }]);
  s.document.visibilityState = 'hidden';
  s.document.dispatchEvent(new (parseHTML('').window.Event)('visibilitychange'));
  s.advance();
  assert.equal(s.events('view_service').length, 0);
});

test('URL/referrer minimisation preserves only approved campaign labels', () => {
  const s = setup({ saved: choice(), url: 'https://mcmillantendering.com.au/?utm_source=linkedin&utm_medium=social&utm_campaign=gojiberry_outreach&utm_content=automated_message&email=private%40example.test&name=PERSONAL#CONFIDENTIAL',
    referrer: 'https://www.linkedin.com/private/person?email=private@example.test#PERSONAL' });
  const config = s.configs()[0][2];
  assert.match(config.page_location, /utm_campaign=gojiberry_outreach/);
  assert.equal(config.page_referrer, 'https://www.linkedin.com/');
  assert.doesNotMatch(JSON.stringify(s.window.dataLayer), /private@|PERSONAL|CONFIDENTIAL|\/private\/person/);
  const badCampaign = setup({ saved: choice(), url: 'https://mcmillantendering.com.au/?utm_campaign=customer_name&utm_source=private%40example.test' });
  assert.equal(badCampaign.configs()[0][2].page_location, 'https://mcmillantendering.com.au/');
});

test('unknown 404 addresses cannot leak personal paths into analytics', () => {
  const s = setup({ saved: choice(), file: '404.html', url: 'https://mcmillantendering.com.au/private@example.test/CONFIDENTIAL' });
  assert.equal(s.configs()[0][2].page_location, 'https://mcmillantendering.com.au/404.html');
  assert.doesNotMatch(JSON.stringify(s.window.dataLayer), /private@|CONFIDENTIAL/);
});

test('sensitive routes and local previews send no vendor requests', () => {
  for (const url of ['https://mcmillantendering.com.au/auth/reset-password/?token=SECRET',
    'https://mcmillantendering.com.au/archive/old/', 'https://mcmillantendering.com.au/big-phils/',
    'http://localhost:4173/']) {
    const s = setup({ saved: choice(true, true), url });
    assert.equal(s.configs().length, 0);
    assert.equal(s.document.getElementById('mcm-google-tag'), null);
    assert.equal(s.document.getElementById('mcm-uet-tag'), null);
  }
});

test('local debug mode captures a queue without loading real measurement scripts', () => {
  const s = setup({ saved: choice(), url: 'http://localhost:4173/?analytics_debug=1' });
  assert.equal(s.configs().length, 1);
  assert.equal(s.configs()[0][2].debug_mode, true);
  assert.equal(s.document.getElementById('mcm-google-tag'), null);
});

test('advertising requires separate consent and is suppressed for unsafe URLs', () => {
  const s = setup({ saved: choice(true, true), file: 'apps/submissions-pdf.html' });
  assert.ok(s.document.getElementById('mcm-uet-tag'));
  assert.equal(s.configs().length, 1);
  assert.ok(s.window.dataLayer.some(args => args[0] === 'config' && args[1] === 'AW-18147235295'));
  const unsafe = setup({ saved: choice(true, true), url: 'https://mcmillantendering.com.au/?email=private@example.test' });
  assert.equal(unsafe.document.getElementById('mcm-uet-tag'), null);
});

test('revoking consent disables analytics, clears measurement cookies and reloads', () => {
  const s = setup({ saved: choice(true, true) });
  s.approve('essential');
  assert.equal(s.window['ga-disable-' + ga], true);
  assert.equal(s.reloads(), 1);
  assert.ok(s.cookies.some(value => value.startsWith('_ga=;')));
  assert.ok(s.cookies.some(value => value.startsWith('_uetvid=;')));
  assert.equal(s.cookies.some(value => value.startsWith('essential=')), false);
  s.click(s.link('tel:+61400123456'));
  assert.equal(s.events('phone_click').length, 0);
});

test('all six finished campaign URLs retain their approved attribution labels', () => {
  const campaigns = JSON.parse(readFileSync(join(root, 'tests/fixtures/campaign-urls.json'), 'utf8'));
  assert.equal(campaigns.length, 6);
  assert.equal(new Set(campaigns.map(row => row.url)).size, 6);
  for (const row of campaigns) {
    const s = setup({ saved: choice(), url: row.url });
    assert.equal(s.configs()[0][2].page_location, row.url, row.activity);
  }
});

test('published contact links use the verified existing email and phone', () => {
  const s = setup({ saved: choice(), file: 'privacy-policy.html' });
  const email = s.document.querySelector('a[href="mailto:stu_macca@yahoo.co.uk"]');
  const phone = s.document.querySelector('a[href="tel:+61418961802"]');
  assert.ok(email);
  assert.ok(phone);
  s.click(email);
  s.click(phone);
  assert.equal(s.events('email_click')[0][2].contact_context, 'consulting');
  assert.equal(s.events('phone_click')[0][2].contact_context, 'consulting');
});

test('Google initialization and custom events explicitly suppress user-provided data enrichment', async () => {
  const s = setup({ saved: choice() });
  await s.submit();
  const globalSetting = s.window.dataLayer.find(args => args[0] === 'set' && args[1] === 'user_data');
  assert.ok(globalSetting);
  assert.equal(Object.keys(globalSetting[2]).length, 0);
  assert.equal(Object.keys(s.configs()[0][2].user_data).length, 0);
  assert.equal(Object.keys(s.events('generate_lead')[0][2].user_data).length, 0);
});

test('withdrawing advertising alone preserves the permitted analytics session cookies', () => {
  const s = setup({ saved: choice(true, true) });
  s.approve('analytics');
  assert.equal(s.window['ga-disable-' + ga], false);
  assert.equal(s.reloads(), 1);
  assert.equal(s.cookies.some(value => value.startsWith('_ga')), false);
  assert.ok(s.cookies.some(value => value.startsWith('_uetvid=')));
});
