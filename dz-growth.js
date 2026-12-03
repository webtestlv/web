/* Dzintars · Version 18: аналитика GA4 с согласием посетителя, проверка «не робот» (Turnstile) и переходы
   с поисковых страниц в приложение. Своего оформления не добавляет: окно согласия — это окно приложения (dz7-modal).
   Подключается на home.html и auth.html сразу после dz-api.js, а на серверных страницах — самим воркером. */
(function () {
  "use strict";
  if (window.DzGrowth) return;

  var doc = document, me = doc.currentScript, ds = (me && me.dataset) || {};
  var SSR = !!ds.page;                                   // серверная страница: настройки приходят в атрибутах тега
  var LANGS = ["lv", "ru", "en"], CONSENT = "dz_consent";
  var TEXT = {
    lv: { title: "Sīkdatnes", text: "Google Analytics sīkdatnes palīdz mums saprast, kā uzlabot vietni. Tās ieslēdzam tikai ar jūsu piekrišanu.", more: "Privātuma politika", no: "Noraidīt", yes: "Piekrītu" },
    ru: { title: "Файлы cookie", text: "Cookie Google Analytics помогают нам понять, как улучшить сайт. Включаем их только с вашего согласия.", more: "Политика конфиденциальности", no: "Отклонить", yes: "Принять" },
    en: { title: "Cookies", text: "Google Analytics cookies help us understand how to improve the site. We turn them on only with your consent.", more: "Privacy policy", no: "Reject", yes: "Accept" }
  };
  // Переходы из AI-ассистентов: по адресу, с которого пришли, или по метке utm_source (её добавляет, например, ChatGPT).
  var AI = [["chatgpt", /(^|\.)(chatgpt\.com|chat\.openai\.com)$/], ["perplexity", /(^|\.)perplexity\.ai$/], ["gemini", /^gemini\.google\.com$/], ["claude", /(^|\.)claude\.ai$/], ["copilot", /^copilot\.microsoft\.com$/]];
  var KEEP = /^(utm_[a-z]+|gclid|gbraid|wbraid|fbclid|msclkid|srsltid|page)$/;

  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* приватный режим */ } }
  function lang() {
    if (SSR) return ds.lang || "lv";
    var l = "";
    try { l = window.Dzintars.i18n.getLang(); } catch (e) { l = get("dz_lang"); }
    return LANGS.indexOf(l) >= 0 ? l : "lv";
  }
  function logged() {
    if (window.DzApi && window.DzApi.isLoggedIn) return window.DzApi.isLoggedIn();
    return !!get("dz_token");
  }
  function ready(fn) { if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", fn); else fn(); }
  function whenLoaded(fn) { if (doc.readyState === "complete") setTimeout(fn, 0); else window.addEventListener("load", function () { setTimeout(fn, 0); }); }
  function origin(u) { try { return new URL(u).origin; } catch (e) { return ""; } }

  // Язык из ссылки (?lang=ru) применяется до того, как приложение выберет свой.
  var startParams = new URLSearchParams(location.search);
  if (!SSR && LANGS.indexOf(startParams.get("lang")) >= 0) set("dz_lang", startParams.get("lang"));
  var landing = { referrer: doc.referrer || "", utm: String(startParams.get("utm_source") || "").toLowerCase() };

  // ---- настройки ----------------------------------------------------------------------------------------
  var config = null;
  function loadConfig() {
    if (config) return config;
    if (SSR) config = Promise.resolve({ ga4_id: ds.ga || "", public_url: location.origin, turnstile_site_key: "" });
    else {
      var base = (window.DzApi && window.DzApi.API_BASE_URL) || "";
      config = base ? fetch(base + "/api/config").then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { config = null; return {}; }) : Promise.resolve({});
    }
    return config;
  }

  // ---- Google Analytics 4: загружается только после согласия -------------------------------------------
  var gaId = "", gaOn = false;
  function gtag() { window.dataLayer.push(arguments); }
  function cleanUrl(u) {                                  // в аналитику не уходят номера, почта и прочее из адреса
    try {
      var url = new URL(u), q = new URLSearchParams();
      url.searchParams.forEach(function (v, k) { if (KEEP.test(k)) q.append(k, v); });
      var s = q.toString();
      return url.origin + url.pathname + (s ? "?" + s : "");
    } catch (e) { return ""; }
  }
  function track(name, data) {
    if (!gaOn) return;
    var p = { content_language: lang() };
    for (var k in data || {}) if (data[k] !== undefined && data[k] !== null && data[k] !== "") p[k] = data[k];
    gtag("event", name, p);
  }
  function noPersonal(s) {                                // Google запрещает передавать в аналитику почту и телефоны
    return String(s).replace(/\S+@\S+/g, "[email]").replace(/\+?\d(?:[\s().-]?\d){6,}/g, "[number]");
  }
  function aiSource() {
    var host = "";
    try { host = new URL(landing.referrer).hostname; } catch (e) { /* прямой заход */ }
    for (var i = 0; i < AI.length; i++) if (AI[i][1].test(host) || (landing.utm && (AI[i][1].test(landing.utm) || landing.utm === AI[i][0]))) return AI[i][0];
    return "";
  }
  function startGa(id) {
    if (gaOn || !/^G-[A-Z0-9]{4,20}$/i.test(id || "")) return;
    window["ga-disable-" + id] = false;
    gaOn = true;
    window.dataLayer = window.dataLayer || [];
    if (gaId) { gtag("consent", "update", { analytics_storage: "granted" }); return; }   // согласие вернули на этой же странице
    gaId = id;
    window.gtag = window.gtag || gtag;
    gtag("consent", "default", { analytics_storage: "granted", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" });
    gtag("js", new Date());
    var cfg = { content_language: lang(), page_location: cleanUrl(location.href), page_type: ds.page || "app" };
    if (landing.referrer) cfg.page_referrer = cleanUrl(landing.referrer);
    gtag("config", id, cfg);
    var s = doc.createElement("script");
    s.async = true; s.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(id);
    doc.head.appendChild(s);
    var ai = aiSource();
    if (ai) {
      var seen = false;
      try { seen = sessionStorage.getItem("dz_ai") === ai; sessionStorage.setItem("dz_ai", ai); } catch (e) { /* без памяти */ }
      if (!seen) track("ai_referral", { ai_source: ai });
    }
  }
  function stopGa() {
    if (gaId) {
      if (gaOn) gtag("consent", "update", { analytics_storage: "denied" });
      window["ga-disable-" + gaId] = true;
    }
    gaOn = false;
    var parts = location.hostname.split("."), domains = ["", location.hostname];
    if (parts.length > 1) domains.push("." + parts.slice(-2).join("."));
    String(doc.cookie || "").split(";").forEach(function (c) {
      var name = c.split("=")[0].trim();
      if (!/^_ga/.test(name)) return;
      domains.forEach(function (d) { doc.cookie = name + "=; Max-Age=0; path=/" + (d ? "; domain=" + d : ""); });
    });
  }

  // ---- окно согласия — то самое окно приложения ----------------------------------------------------------
  function el(tag, cls, text) { var e = doc.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  var styled = false;
  function style() {
    if (styled) return;
    styled = true;
    var s = el("style");
    // Только положение: окно не закрывает страницу и стоит над нижней панелью.
    s.textContent = ".dz7-modal-overlay.dz-consent{align-items:flex-end;background:none;backdrop-filter:none;-webkit-backdrop-filter:none;pointer-events:none;padding-bottom:calc(var(--tabbar-h,62px) + 12px + env(safe-area-inset-bottom,0px))}" +
      ".dz-consent .dz7-modal{pointer-events:auto;max-height:70vh;overflow:auto}" +
      ".dz-captcha{position:fixed;left:0;right:0;bottom:16px;z-index:2100;display:flex;justify-content:center;pointer-events:none}" +
      ".dz-captcha.is-open{pointer-events:auto}.dz-captcha.dz7-modal-overlay{top:0;bottom:0;align-items:center}.dz-captcha .dz7-modal{width:auto;max-width:calc(100vw - 24px)}";
    doc.head.appendChild(s);
  }
  function banner(cfg) {
    if (doc.getElementById("dz-consent") || !doc.querySelector("nav.tabbar")) return;
    style();
    var l = lang(), T = TEXT[l];
    var ov = el("div", "dz7-modal-overlay dz-consent is-open"); ov.id = "dz-consent";
    var box = el("div", "dz7-modal"); box.setAttribute("role", "dialog"); box.setAttribute("aria-labelledby", "dz-consent-title"); box.setAttribute("aria-describedby", "dz-consent-text");
    var h = el("h2", "dz7-modal-title", T.title); h.id = "dz-consent-title";
    var p = el("p", "dz7-modal-text", T.text + " "); p.id = "dz-consent-text";
    var a = el("a", "", T.more);
    a.href = (SSR ? "" : (cfg.public_url || (window.DzApi && window.DzApi.API_BASE_URL) || "")) + "/" + l + "/privacy";
    a.style.color = "var(--ink-700)";
    p.appendChild(a);
    var row = el("div", "dz7-modal-actions");
    [["denied", T.no, "dz7-btn"], ["granted", T.yes, "dz7-btn dz7-btn-primary"]].forEach(function (b) {
      var btn = el("button", b[2], b[1]); btn.type = "button"; btn.setAttribute("data-consent", b[0]);
      btn.addEventListener("click", function () {
        set(CONSENT, b[0]);
        ov.remove();
        if (b[0] === "granted") startGa(cfg.ga4_id); else stopGa();
      });
      row.appendChild(btn);
    });
    box.appendChild(h); box.appendChild(p); box.appendChild(row); ov.appendChild(box);
    doc.body.appendChild(ov);
  }
  function openConsent() { return loadConfig().then(function (cfg) { if (cfg.ga4_id) banner(cfg); }); }
  function initAnalytics() {
    loadConfig().then(function (cfg) {
      if (!cfg.ga4_id) return;
      if (get(CONSENT) === "granted") startGa(cfg.ga4_id);
      else if (get(CONSENT) !== "denied") banner(cfg);
      Array.prototype.forEach.call(doc.querySelectorAll("[data-dz-consent]"), function (b) {
        b.hidden = false;
        b.addEventListener("click", function () { banner(cfg); });
      });
    });
  }

  // ---- проверка «не робот» (Cloudflare Turnstile): окно появляется, только если Cloudflare просит действие ----
  var turnstileLoad = null;
  function loadTurnstile() {
    if (window.turnstile) return Promise.resolve();
    if (!turnstileLoad) turnstileLoad = new Promise(function (resolve, reject) {
      var s = doc.createElement("script");
      s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"; s.async = true;
      s.onload = function () { if (window.turnstile) resolve(); else { turnstileLoad = null; reject(new Error("turnstile")); } };
      s.onerror = function () { turnstileLoad = null; s.remove(); reject(new Error("turnstile")); };
      doc.head.appendChild(s);
    });
    return turnstileLoad;
  }
  function captchaToken(action) {
    return loadConfig().then(function (cfg) {
      if (!cfg.turnstile_site_key) return "";
      return loadTurnstile().then(function () {
        return new Promise(function (resolve) {
          style();
          var wrap = el("div", "dz-captcha"), box = el("div"), slot = el("div"), done = false, id = null;
          box.appendChild(slot); wrap.appendChild(box); doc.body.appendChild(wrap);
          var timer = setTimeout(function () { finish(""); }, 90000);
          function finish(token) {
            if (done) return;
            done = true; clearTimeout(timer);
            setTimeout(function () { try { if (id !== null) window.turnstile.remove(id); } catch (e) { /* уже убран */ } wrap.remove(); }, 0);
            resolve(token || "");
          }
          wrap.addEventListener("click", function (ev) { if (ev.target === wrap) finish(""); });
          id = window.turnstile.render(slot, {
            sitekey: cfg.turnstile_site_key, action: action || "form", language: lang() === "lv" ? "auto" : lang(), appearance: "interaction-only",
            "before-interactive-callback": function () { wrap.className = "dz-captcha dz7-modal-overlay is-open"; box.className = "dz7-modal"; },
            callback: finish, "error-callback": function () { finish(""); return true; }, "timeout-callback": function () { finish(""); }
          });
        });
      });
    }).catch(function () { return ""; });                 // без токена сервер сам ответит «проверка не пройдена»
  }
  window.DzCaptcha = { token: captchaToken };

  // ---- события: регистрация, публикация, сообщения, сделки ------------------------------------------------
  function wrap(name, after) {
    var api = window.DzApi, fn = api && api[name];
    if (typeof fn !== "function") return;
    api[name] = function () {
      var args = arguments, out = fn.apply(api, args);
      if (out && typeof out.then === "function") out.then(function (res) { try { after(res || {}, args); } catch (e) { /* аналитика не мешает работе */ } }, function () {});
      return out;
    };
  }
  function method(login) { return String(login || "").indexOf("@") >= 0 ? "email" : "phone"; }
  function deal(other) { return function (res) { track(res.status === "COMPLETED" ? "deal_completed" : other, { deal_id: res.id }); }; }
  function newLead(id) {                                    // один диалог — один лид, даже если чат открывают снова
    var list = [];
    try { list = JSON.parse(get("dz_leads") || "[]"); } catch (e) { list = []; }
    if (!Array.isArray(list)) list = [];
    if (list.indexOf(id) >= 0) return false;
    list.push(id); set("dz_leads", JSON.stringify(list.slice(-200)));
    return true;
  }
  function wrapApi() {
    var lastQuery = "";
    wrap("register", function (u, a) { track("sign_up", { method: method(a[0]) }); });
    wrap("login", function (u, a) { track("login", { method: method(a[0]) }); });
    wrap("createListing", function (l, a) { var b = a[0] || {}; track("publish_listing", { listing_id: l.id, listing_category: b.category, deal_type: b.deal_type }); });
    wrap("updateListing", function (l, a) { track("edit_listing", { listing_id: a[0] }); });
    wrap("markListingSold", function (l, a) { track("listing_sold", { listing_id: a[0] }); });
    wrap("createConversation", function (c, a) { if (gaOn && c.id !== undefined && newLead(c.id)) track("generate_lead", { listing_id: a[0] }); });
    wrap("sendMessage", function () { track("chat_message"); });
    wrap("initiateDeal", deal("deal_started"));
    wrap("confirmDeal", deal("deal_confirmed"));
    wrap("disputeDeal", deal("deal_disputed"));
    wrap("cancelDeal", deal("deal_cancelled"));
    wrap("confirmTransaction", deal("transaction_confirmed"));
    wrap("submitReview", function (r, a) { track("review_submitted", { rating: a[1] && a[1].rating }); });
    wrap("addFavorite", function (r, a) { track("favorite_added", { listing_id: a[0] }); });
    wrap("getListings", function (r, a) {
      var p = a[0] || {}, q = String(p.q || "").trim();
      if (q && !p.cursor && q !== lastQuery) track("search", { search_term: noPersonal(q).slice(0, 100) });
      lastQuery = q;
    });
  }

  // ---- переходы с поисковых страниц в приложение: ?category=cars, ?listing=5&action=chat и т. п. -----------
  function $(sel) { return doc.querySelector(sel); }
  function waitFor(test, then) {
    var n = 0;
    (function again() { if (test()) then(); else if (++n < 60) setTimeout(again, 150); })();
  }
  function authSheet() { if (window.openAuthSheet) window.openAuthSheet(); }
  function openListing(id) { window.dispatchEvent(new CustomEvent("dz:listing-card-click", { detail: { id: Number(id) } })); }
  function deepLinks() {
    var p = new URLSearchParams(location.search), v = {}, found = false;
    ["lang", "q", "category", "city", "listing", "action", "tab"].forEach(function (k) {
      if (p.has(k)) { v[k] = String(p.get(k)).slice(0, 100); p.delete(k); found = true; }
    });
    if (!found) return;
    var rest = p.toString();
    try { history.replaceState(history.state, "", location.pathname + (rest ? "?" + rest : "") + location.hash); } catch (e) { /* адрес останется */ }
    loadConfig().then(function (cfg) {
      // Действия от имени пользователя (чат, сохранение поиска) — только после перехода с наших же страниц.
      var from = origin(landing.referrer);
      var trusted = !!from && [location.origin, origin(window.DzApi && window.DzApi.API_BASE_URL), origin(cfg.public_url)].indexOf(from) >= 0;
      if (/^(favorites|listings|messages|profile)$/.test(v.tab || "")) {
        var tab = $('.tab-item[data-tab="' + v.tab + '"]');
        if (tab && window.switchTab) window.switchTab(tab);
      }
      if ((v.q || v.category || v.city) && window.DzSearchFilters) {
        var f = {};
        if (v.q) f.q = v.q;
        if (v.city) f.city = v.city;
        var category = /^[a-z0-9-]{1,40}$/.test(v.category || "") ? v.category : "";
        var apply = function () {
          Promise.resolve(window.DzSearchFilters.applyParams(f)).then(function () {
            if (v.action === "savesearch" && trusted) waitFor(function () { var r = $("#dz7-save-row"); return r && !r.hidden; }, function () { var b = $("#dz7-save-btn"); if (b && !b.classList.contains("is-on")) b.click(); });
            if (v.action === "filters" && window.openFilterSheet) window.openFilterSheet();
          });
        };
        if (category) { f.category = category; waitFor(function () { return $('#filter-category option[value="' + category + '"]'); }, apply); } else apply();
      } else if (v.action === "filters" && window.openFilterSheet) window.openFilterSheet();

      if (/^\d{1,12}$/.test(v.listing || "")) {
        openListing(v.listing);
        if (v.action === "chat" && trusted) {
          if (!logged()) authSheet();
          else window.DzApi.getListing(Number(v.listing)).then(function (l) {
            return window.DzApi.createConversation(l.id).then(function (c) { if (window.DzChat) window.DzChat.open(c.id, { listingTitle: l.title }); });
          }).catch(function () { /* своё объявление или нет связи — остаётся открытая карточка */ });
        }
      }
      if (v.action === "post") { if (logged() && window.openListingSheet) window.openListingSheet(); else authSheet(); }
      if (v.action === "login" && !logged()) authSheet();
      if (v.action === "foryou") { var row = $(".foryou-row"); if (row) row.click(); }
    });
  }

  // ---- поведение серверных страниц: то, что в приложении делает его скрипт ---------------------------------
  function ssrPage() {
    var fab = doc.getElementById("post-fab");
    if (fab && logged()) fab.hidden = false;
    var sheet = doc.getElementById("detail-sheet"), bar = doc.getElementById("dz8-d-bar");
    if (sheet && bar) sheet.addEventListener("scroll", function () { bar.classList.toggle("is-scrolled", sheet.scrollTop > 150); }, { passive: true });
    var gal = $(".detail-photo-gallery");
    if (gal) {
      var slides = gal.children, counter = doc.getElementById("dz8-d-counter");
      var dots = doc.querySelectorAll(".detail-photo-dot"), thumbs = doc.querySelectorAll(".dz8-d-thumb");
      var index = function () { return gal.clientWidth ? Math.max(0, Math.min(slides.length - 1, Math.round(gal.scrollLeft / gal.clientWidth))) : 0; };
      var go = function (i) { i = (i + slides.length) % slides.length; gal.scrollTo({ left: i * gal.clientWidth, behavior: "smooth" }); };
      gal.addEventListener("scroll", function () {
        var i = index();
        if (counter) counter.textContent = (i + 1) + " / " + slides.length;
        Array.prototype.forEach.call(dots, function (d, k) { d.classList.toggle("is-active", k === i); });
        Array.prototype.forEach.call(thumbs, function (d, k) { d.classList.toggle("is-on", k === i); });
      }, { passive: true });
      var prev = doc.getElementById("detail-photo-prev"), next = doc.getElementById("detail-photo-next");
      if (prev) prev.addEventListener("click", function () { go(index() - 1); });
      if (next) next.addEventListener("click", function () { go(index() + 1); });
      [dots, thumbs].forEach(function (list) { Array.prototype.forEach.call(list, function (b, k) { b.addEventListener("click", function () { go(k); }); }); });
    }
    var info = $(".dz8-d");
    var id = info ? info.getAttribute("data-id") : "";
    if (id) track("view_listing", { listing_id: Number(id) });
    doc.addEventListener("click", function (ev) {
      var a = ev.target.closest && ev.target.closest("[data-dz-contact],#detail-call-btn");
      if (a) track("contact_click", { listing_id: Number(id), method: a.id === "detail-call-btn" ? "phone" : "chat" });
    });
  }

  window.DzGrowth = { track: track, openConsent: openConsent };

  if (SSR) {
    ready(function () {
      loadConfig().then(function (cfg) { if (cfg.ga4_id && get(CONSENT) === "granted") startGa(cfg.ga4_id); initAnalytics(); ssrPage(); });
    });
  } else {
    wrapApi();
    window.addEventListener("dz:listing-card-click", function (ev) { if (ev.detail && ev.detail.id) track("view_listing", { listing_id: Number(ev.detail.id) }); });
    ready(initAnalytics);
    whenLoaded(function () {
      deepLinks();
      if (startParams.get("action") === "cookies") openConsent();
    });
  }
})();
