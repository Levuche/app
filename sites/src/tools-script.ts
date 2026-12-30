/*
 * The one script a creator's page can run (docs/SITES.md, "Tools on a
 * page"): the same fixed text for every page, served from the page's own
 * domain at /levuche/tools.js, and only on a page with a tool on. It holds
 * nothing of the creator's: which tools are on, and their IDs, are in a data
 * block on the page (sites/src/page-tools.ts), checked there and here.
 *
 * What it does, in order:
 * 1. Stops at once when the browser asks sites not to track.
 * 2. Keeps what's typed in a form from every tool: it's the first listener
 *    on the page, events inside a form go no further, and a box's value
 *    reads as empty. The form itself still works, as it needs no script.
 * 3. Asks, where a tool waits for a yes and there's no answer yet, and keeps
 *    the answer in this browser for six months.
 * 4. Loads the tools that may run, after the page has shown.
 * 5. After a change of mind, clears what they left, then opens the page
 *    again without them.
 *
 * Plain old JavaScript in a string, so nothing a build adds can end up in
 * it. page-tools.test.ts runs it against a small stand-in for a browser.
 */
// words-ok: JSON. This is the script itself; nobody reads it.
export const TOOLS_JS = String.raw`(function (w, d) {
  'use strict';
  var box = d.getElementById('lv-tools');
  if (!box) return;
  var conf;
  try { conf = JSON.parse(box.textContent); } catch (e) { return; }
  var ask = d.getElementById('lv-ask');
  // On a test page (conf.test) its owner reads how each tool is doing.
  function tell(tool, how) {
    var line = conf.test && d.querySelector('[data-test-tool="' + tool + '"] [data-how]');
    if (line) { line.textContent = conf.test[how]; line.setAttribute('data-how', how); }
  }
  var nav = w.navigator;
  var KEY = 'levuche-tools';
  var KEEP = 183 * 864e5;
  var ALLOWED = /^(utm_(source|medium|campaign|term|content|id)|gclid|gbraid|wbraid|fbclid|ttclid|epik|ref)$/;

  function off(tool, id) {
    if (tool === 'google-analytics') w['ga-disable-' + id] = true;
    if (tool === 'clarity' && w.clarity) try { w.clarity('consent', false); } catch (e) {}
    if (tool === 'pinterest-tag' && w.pintrk) try { w.pintrk('setconsent', false); } catch (e) {}
  }
  function matches(name, list) {
    return list.some(function (one) {
      return one.slice(-1) === '*' ? name.indexOf(one.slice(0, -1)) === 0 : name === one;
    });
  }
  function clear(list) {
    var parts = w.location.hostname.split('.'), hosts = [''];
    for (var at = 0; at < parts.length - 1; at++) hosts.push('; domain=.' + parts.slice(at).join('.'));
    d.cookie.split(';').forEach(function (pair) {
      var name = pair.split('=')[0].trim();
      if (!name || !matches(name, list)) return;
      hosts.forEach(function (host) { d.cookie = name + '=; path=/; max-age=0' + host; });
    });
    [w.localStorage, w.sessionStorage].forEach(function (store) {
      try {
        Object.keys(store).forEach(function (name) {
          if (matches(name, list) || (list.indexOf('_fbp') !== -1 && /^\d+\^\$/.test(name))) store.removeItem(name);
        });
      } catch (e) {}
    });
  }

  if (nav.globalPrivacyControl === true || nav.doNotTrack === '1' || w.doNotTrack === '1') {
    var quiet = d.getElementById('lv-ask-quiet');
    if (conf.manage && quiet) quiet.hidden = false;
    conf.tools.forEach(function (one) { tell(one.tool, 'quiet'); });
    // A yes from before the browser said so has left things behind.
    var said = read();
    conf.tools.forEach(function (one) { if (said && agreed(one, said)) clear(one.leaves); });
    return;
  }

  // Only words and choices a visitor makes in a form: never seen by a tool.
  ['input', 'change', 'submit', 'click', 'focus', 'focusin', 'focusout', 'blur',
    'keydown', 'keyup', 'keypress', 'beforeinput', 'paste', 'copy', 'cut',
    'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend',
    'formdata', 'invalid', 'reset', 'compositionstart', 'compositionupdate',
    'compositionend'].forEach(function (type) {
    w.addEventListener(type, function (event) {
      var at = event.target;
      if (at && at.closest && at.closest('form,input,textarea,select')) event.stopImmediatePropagation();
    }, true);
  });

  // And what's in a box reads as empty to any script: the browser sends the
  // form from what it holds itself, so nothing a visitor types is lost.
  [['HTMLInputElement', ['value', 'valueAsNumber', 'valueAsDate', 'files']], ['HTMLTextAreaElement', ['value']], ['HTMLSelectElement', ['value', 'selectedOptions', 'selectedIndex']]].forEach(function (pair) {
    var proto = w[pair[0]] && w[pair[0]].prototype;
    if (!proto) return;
    pair[1].forEach(function (name) {
      try {
        Object.defineProperty(proto, name, { configurable: false, enumerable: true, get: function () { return name === 'value' ? '' : null; }, set: function () {} });
      } catch (e) {}
    });
  });
  if (w.FormData) {
    var Data = w.FormData;
    w.FormData = function () { return new Data(); };
    w.FormData.prototype = Data.prototype;
    try { Data.prototype.constructor = w.FormData; } catch (e) {}
  }
  // The same for what's ticked and picked, but for the boxes of our own.
  [['HTMLInputElement', 'checked'], ['HTMLOptionElement', 'selected']].forEach(function (pair) {
    var proto = w[pair[0]] && w[pair[0]].prototype;
    var real = proto && Object.getOwnPropertyDescriptor(proto, pair[1]);
    if (!real || !real.get) return;
    var ours = function (one) { return ask && ask.contains(one); };
    Object.defineProperty(proto, pair[1], {
      configurable: false, enumerable: true,
      get: function () { return ours(this) ? real.get.call(this) : false; },
      set: function (value) { if (ours(this)) real.set.call(this, value); }
    });
  });

  function read() {
    try {
      var kept = JSON.parse(w.localStorage.getItem(KEY));
      if (kept && kept.at > Date.now() - KEEP && kept.asked && kept.yes) return kept;
    } catch (e) {}
    return null;
  }
  function keep(yes) {
    try {
      w.localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), asked: askingNow(), yes: yes }));
    } catch (e) {}
  }
  // The tools that wait for a yes, by name: a yes to one company's tool is
  // never a yes to another's that came later.
  function askingNow() {
    return conf.tools.filter(function (one) { return one.asks; }).map(function (one) { return one.tool; });
  }
  function agreed(one, kept) {
    return !one.asks || Boolean(kept) && kept.asked.indexOf(one.tool) !== -1 && kept.yes.indexOf(one.group) !== -1;
  }
  function waiting() {
    return conf.tools.filter(function (one) { return one.asks; }).map(function (one) { return one.group; })
      .filter(function (group, at, all) { return all.indexOf(group) === at; });
  }
  var now = null;
  function add(src) {
    var script = d.createElement('script'), tool = now;
    script.async = true;
    script.onload = function () { tell(tool, 'loaded'); };
    script.onerror = function () { tell(tool, 'failed'); };
    tell(tool, 'loading');
    script.src = src;
    d.head.appendChild(script);
  }

  var START = {
    'google-analytics': function (id) {
      w.dataLayer = w.dataLayer || [];
      function gtag() { w.dataLayer.push(arguments); }
      gtag('consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'granted' });
      gtag('js', new Date());
      gtag('config', id, { cookie_domain: conf.test ? 'none' : 'auto', allow_google_signals: false, allow_ad_personalization_signals: false, page_location: w.location.href.split('#')[0] });
      add('https://www.googletagmanager.com/gtag/js?id=' + id);
    },
    plausible: function (id) {
      w.plausible = w.plausible || function () { (w.plausible.q = w.plausible.q || []).push(arguments); };
      w.plausible.init = w.plausible.init || function (how) { w.plausible.o = how || {}; };
      w.plausible.init({ formSubmissions: false, outboundLinks: false, fileDownloads: false });
      add('https://plausible.io/js/' + id + '.js');
    },
    clarity: function (id) {
      d.documentElement.setAttribute('data-clarity-mask', 'true');
      w.clarity = w.clarity || function () { (w.clarity.q = w.clarity.q || []).push(arguments); };
      w.clarity('consentv2', { ad_Storage: 'denied', analytics_Storage: 'granted' });
      add('https://www.clarity.ms/tag/' + id);
    },
    'meta-pixel': function (id) {
      if (!w.fbq) {
        var fbq = w.fbq = function () {
          if (fbq.callMethod) fbq.callMethod.apply(fbq, arguments); else fbq.queue.push(arguments);
        };
        w._fbq = w._fbq || fbq;
        fbq.push = fbq; fbq.loaded = true; fbq.version = '2.0'; fbq.queue = [];
      }
      w.fbq('set', 'autoConfig', false, id);
      w.fbq('init', id);
      w.fbq('track', 'PageView');
      add('https://connect.facebook.net/en_US/fbevents.js');
    },
    'tiktok-pixel': function (id) {
      w.TiktokAnalyticsObject = 'ttq';
      var ttq = w.ttq = w.ttq || [];
      ttq.methods = ['page', 'track', 'identify', 'instances', 'debug', 'on', 'off', 'once', 'ready', 'alias', 'group', 'enableCookie', 'disableCookie', 'holdConsent', 'revokeConsent', 'grantConsent'];
      ttq.setAndDefer = function (on, method) {
        on[method] = function () { on.push([method].concat(Array.prototype.slice.call(arguments, 0))); };
      };
      ttq.methods.forEach(function (method) { ttq.setAndDefer(ttq, method); });
      ttq.instance = function (name) {
        var one = ttq._i[name] || [];
        ttq.methods.forEach(function (method) { ttq.setAndDefer(one, method); });
        return one;
      };
      var from = 'https://analytics.tiktok.com/i18n/pixel/events.js';
      ttq._i = ttq._i || {}; ttq._i[id] = []; ttq._i[id]._u = from;
      ttq._t = ttq._t || {}; ttq._t[id] = +new Date();
      ttq._o = ttq._o || {}; ttq._o[id] = {};
      ttq.page();
      add(from + '?sdkid=' + id + '&lib=ttq');
    },
    'pinterest-tag': function (id) {
      if (!w.pintrk) {
        w.pintrk = function () { w.pintrk.queue.push(Array.prototype.slice.call(arguments)); };
        w.pintrk.queue = []; w.pintrk.version = '3.0';
      }
      w.pintrk('setconsent', true);
      w.pintrk('load', id);
      w.pintrk('page');
      add('https://s.pinimg.com/ct/core.js');
    }
  };

  // Codes in the address that aren't an ad's tags stay out of the tools, and
  // so does the address of the page before when it was one of this site's: it
  // can be the page someone bought on.
  function tidyAddress() {
    try {
      if (d.referrer && new URL(d.referrer).host === w.location.host)
        Object.defineProperty(d, 'referrer', { configurable: true, get: function () { return ''; } });
    } catch (e) {}
    try {
      var url = new URL(w.location.href), gone = false;
      Array.from(url.searchParams.keys()).forEach(function (name) {
        if (!ALLOWED.test(name)) { url.searchParams.delete(name); gone = true; }
      });
      if (gone) w.history.replaceState(w.history.state, '', url.href);
    } catch (e) {}
  }

  var ran = {};
  function run(kept) {
    var due = conf.tools.filter(function (one) {
      return !ran[one.tool] && START[one.tool] && /^[A-Za-z0-9_-]{4,80}$/.test(one.id) &&
        agreed(one, kept);
    });
    if (!due.length) return;
    tidyAddress();
    due.forEach(function (one) {
      ran[one.tool] = true;
      now = one.tool;
      try { START[one.tool](one.id); } catch (e) {}
    });
  }

  function decide(yes) {
    var before = read();
    keep(yes);
    var given = { asked: askingNow(), yes: yes };
    var stopped = conf.tools.filter(function (one) {
      return !agreed(one, given) && (ran[one.tool] || agreed(one, before));
    });
    if (ask) ask.hidden = !conf.manage;
    said(yes);
    conf.tools.forEach(function (one) { if (!agreed(one, given)) tell(one.tool, 'no'); });
    if (stopped.length) {
      stopped.forEach(function (one) { off(one.tool, one.id); clear(one.leaves); });
      w.location.reload();
      return;
    }
    run(given);
  }
  // A page kept open, in another tab or behind the Back button, follows an
  // answer given since.
  function follow() {
    var kept = read();
    if (conf.tools.some(function (one) { return ran[one.tool] && !agreed(one, kept); })) w.location.reload();
  }
  w.addEventListener('pageshow', function (event) { if (event.persisted) follow(); });
  w.addEventListener('storage', function (event) { if (event.key === KEY || event.key === null) follow(); });

  function boxes() { return ask ? Array.from(ask.querySelectorAll('input[data-group]')) : []; }
  function said(yes) {
    boxes().forEach(function (one) { one.checked = yes.indexOf(one.getAttribute('data-group')) !== -1; });
    var line = d.getElementById('lv-ask-said');
    if (line) {
      line.textContent = line.getAttribute(yes.length ? (yes.length === waiting().length ? 'data-all' : 'data-some') : 'data-none');
    }
  }

  function start() {
    var asks = waiting();
    var kept = read();
    // A tool added since the answer is asked about again.
    var known = kept && askingNow().every(function (tool) { return kept.asked.indexOf(tool) !== -1; });
    // What a tool wrote on its way out, after a no. With no answer yet nothing
    // is touched: another site on the same domain may have put it there.
    if (kept) conf.tools.forEach(function (one) {
      if (kept.asked.indexOf(one.tool) !== -1 && !agreed(one, kept)) clear(one.leaves);
    });
    if (ask && asks.length) {
      ask.addEventListener('click', function (event) {
        var button = event.target.closest && event.target.closest('button[data-answer]');
        if (!button) return;
        var answer = button.getAttribute('data-answer');
        decide(answer === 'all' ? waiting() : answer === 'none' ? [] : boxes().filter(function (one) { return one.checked; }).map(function (one) { return one.getAttribute('data-group'); }));
      });
      if (known) said(kept.yes);
      if (!known || conf.manage) ask.hidden = false;
    }
    if (known) conf.tools.forEach(function (one) { if (!agreed(one, kept)) tell(one.tool, 'no'); });
    run(kept);
  }

  if (d.readyState === 'complete') start(); else w.addEventListener('load', start);
})(window, document);
`;
