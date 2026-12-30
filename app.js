/* =========================================================
   5-Step Qualification Flow, Validation & Meta Pixel Dedup
   Structure matching sadiyajewellery.lovable.app
   ========================================================= */
(function () {
  'use strict';

  // amoCRM web-form direct endpoint (form id: 1771953)
  var AMO_CONFIG = {
    endpoint: 'https://forms.amo-forms.ru/queue/add',
    formId: '1771953',
    hash: '3851bffa3a46c8d7b7bbd83cfe88f6b9',
    fields: {
      propiska: 'fields[389199_2]',      // 214317: Toshkent shahri | 214341: Toshkent viloyati | 214343: Boshqa viloyat
      age: 'fields[389251_2]',           // free text ("Yoshingizni yozing")
      ishonchImkon: 'fields[389307_2]',  // 214371: Bor | 214373: Yo'q
      prosrochka: 'fields[389257_2]',    // 214349: Bor | 214351: Yoq
      termsAgree: 'fields[639167_2]',    // free text ("Ha / Yo'q")
      mib: 'fields[389255_2]',           // 214345: Bor | 214347: Yoq
      name: 'fields[name_1]',
      phone: 'fields[388587_1][214099]'
    }
  };
  // Production protections enabled (24h rate limit + permanent disqualification lock)
  var ENABLE_DAILY_LIMIT = true;
  var ENABLE_DISQUAL_LOCK = true;
  var DAY_MS = 24 * 60 * 60 * 1000;

  var STEP_TITLES = {
    1: 'Propiska',
    2: 'Yosh va kredit tarixi',
    3: 'Shartlar',
    4: 'MIB qarzdorligi',
    5: 'Kontakt ma’lumotlari'
  };

  var STORAGE_KEYS = {
    progress: 'zarlux_progress',
    submittedAt: 'zarlux_submitted_at',
    viewContentSent: 'zarlux_vc_sent'
  };

  var COOKIE_KEYS = {
    progress: 'zarlux_progress',
    submittedAt: 'zarlux_sub_ts'
  };

  function safeFbq() {
    if (typeof window.fbq === 'function') {
      try {
        window.fbq.apply(window, arguments);
      } catch (e) {}
    }
  }

  function setCookie(name, value, days) {
    try {
      var expires = new Date(Date.now() + days * DAY_MS).toUTCString();
      document.cookie = name + '=' + encodeURIComponent(value) + '; expires=' + expires + '; path=/; SameSite=Lax';
    } catch (e) {}
  }

  function getCookie(name) {
    try {
      var match = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
      return match ? decodeURIComponent(match[1]) : null;
    } catch (e) {
      return null;
    }
  }

  function lsGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { window.localStorage.setItem(k, v); } catch (e) {} }
  function ssGet(k) { try { return window.sessionStorage.getItem(k); } catch (e) { return null; } }
  function ssSet(k, v) { try { window.sessionStorage.setItem(k, v); } catch (e) {} }

  function readProgress() {
    var sources = [lsGet(STORAGE_KEYS.progress), ssGet(STORAGE_KEYS.progress), getCookie(COOKIE_KEYS.progress)];
    for (var i = 0; i < sources.length; i++) {
      if (sources[i]) {
        try {
          var parsed = JSON.parse(sources[i]);
          if (parsed && typeof parsed === 'object') return parsed;
        } catch (e) {}
      }
    }
    return null;
  }

  function saveProgress(data) {
    try {
      var serialized = JSON.stringify(data);
      lsSet(STORAGE_KEYS.progress, serialized);
      ssSet(STORAGE_KEYS.progress, serialized);
      setCookie(COOKIE_KEYS.progress, serialized, data.status === 'closed' ? 365 : 1);
    } catch (e) {}
  }

  // DOM refs
  var pageMain = document.getElementById('pageMain');
  var quizCard = document.getElementById('quizCard');
  var closedCard = document.getElementById('closedCard');
  var stepCurrent = document.getElementById('stepCurrent');
  var stepTitle = document.getElementById('stepTitle');
  var progressBar = document.getElementById('progressBar');
  var stepPanels = document.querySelectorAll('.step-panel');
  var progressSegs = document.querySelectorAll('.progress-seg');
  var optionItems = document.querySelectorAll('.option-item');
  var continueBtns = document.querySelectorAll('[data-continue]');
  var leadForm = document.getElementById('leadForm');
  var nameInput = document.getElementById('name');
  var phoneInput = document.getElementById('phone');
  var phoneWrap = document.getElementById('phoneWrap');
  var websiteInput = document.getElementById('website');
  var formError = document.getElementById('formError');
  var submitBtn = document.getElementById('submitBtn');
  var submitBtnText = document.getElementById('submitBtnText');

  var state = {
    step: 1,
    answers: {},
    pendingChoice: {},
    status: 'active' // 'active' | 'closed' | 'submitted'
  };

  // ==================== BACK-NAVIGATION GUARD ====================
  function lockHistoryNavigation() {
    try {
      window.history.pushState({ locked: true }, '', window.location.href);
    } catch (e) {}
  }

  window.addEventListener('popstate', lockHistoryNavigation);

  // ==================== MOBILE ACTION BAR (removed in v11) ====================
  function updateMobileBar() {}

  // ==================== STATE CHECKS ====================
  function getSubmittedTs() {
    var raw =
      lsGet(STORAGE_KEYS.submittedAt) ||
      ssGet(STORAGE_KEYS.submittedAt) ||
      getCookie(COOKIE_KEYS.submittedAt);
    var ts = parseInt(raw || '0', 10);
    return isNaN(ts) ? 0 : ts;
  }

  function isSubmittedWithin24h() {
    if (!ENABLE_DAILY_LIMIT) return false;
    var ts = getSubmittedTs();
    return ts > 0 && Date.now() - ts < DAY_MS;
  }

  // ==================== VIEW RENDERING ====================
  function showClosed(reason, fireEvent) {
    state.status = 'closed';
    if (reason) state.answers.disqual_reason = reason;
    if (ENABLE_DISQUAL_LOCK) {
      saveProgress({
        status: 'closed',
        step: state.step,
        answers: state.answers
      });
    } else {
      // During testing, allow refresh (F5) to start cleanly from Step 1
      saveProgress({
        status: 'active',
        step: 1,
        answers: {}
      });
    }

    quizCard.hidden = true;
    closedCard.hidden = false;
    updateMobileBar();
    lockHistoryNavigation();
  }

  function redirectToThanks() {
    state.status = 'submitted';
    updateMobileBar();
    window.location.replace('thanks.html');
  }

  function renderStep(stepNum) {
    state.step = stepNum;
    saveProgress({
      status: 'active',
      step: stepNum,
      answers: state.answers
    });

    if (stepCurrent) stepCurrent.textContent = '0' + stepNum;
    if (stepTitle) stepTitle.textContent = STEP_TITLES[stepNum] || '';
    if (progressBar) progressBar.setAttribute('aria-valuenow', String(stepNum));

    for (var i = 0; i < stepPanels.length; i++) {
      var panel = stepPanels[i];
      var match = Number(panel.getAttribute('data-step')) === stepNum;
      panel.hidden = !match;
      panel.classList.toggle('is-active', match);
    }

    for (var j = 0; j < progressSegs.length; j++) {
      var seg = progressSegs[j];
      var segNum = Number(seg.getAttribute('data-seg'));
      seg.classList.toggle('is-done', segNum < stepNum);
      seg.classList.toggle('is-active', segNum === stepNum);
    }

    // Restore previously selected answer when returning to an earlier step
    if (stepNum >= 1 && stepNum <= 4) {
      var savedChoice = state.pendingChoice[stepNum] || state.answers['step_' + stepNum];
      var stepOptions = document.querySelectorAll('.option-item[data-step="' + stepNum + '"][data-action="select"]');
      var matched = false;
      for (var m = 0; m < stepOptions.length; m++) {
        var optVal = stepOptions[m].getAttribute('data-value');
        var isMatch = Boolean(savedChoice && optVal === savedChoice);
        stepOptions[m].classList.toggle('is-selected', isMatch);
        if (isMatch) matched = true;
      }
      var contBtn = document.querySelector('[data-continue="' + stepNum + '"]');
      if (contBtn) {
        if (matched) {
          state.pendingChoice[stepNum] = savedChoice;
          contBtn.disabled = false;
        } else {
          contBtn.disabled = true;
        }
      }
    }

    updateMobileBar();
    lockHistoryNavigation();
  }

  // ==================== OPTIONS (SELECT + CONTINUE / DISQUALIFY) ====================
  var isAdvancing = false;
  for (var i = 0; i < optionItems.length; i++) {
    optionItems[i].addEventListener('click', function () {
      if (state.status !== 'active' || isAdvancing) return;

      var step = Number(this.getAttribute('data-step'));
      var action = this.getAttribute('data-action');
      var value = this.getAttribute('data-value') || '';
      var reason = this.getAttribute('data-reason') || '';

      if (action === 'disqualify') {
        state.answers['step_' + step] = reason;
        showClosed(reason, true);
        return;
      }

      if (action === 'select') {
        var siblings = document.querySelectorAll('.option-item[data-step="' + step + '"]');
        for (var s = 0; s < siblings.length; s++) {
          siblings[s].classList.remove('is-selected');
        }
        this.classList.add('is-selected');
        state.pendingChoice[step] = value;
        state.answers['step_' + step] = value;

        if (step < 5) {
          isAdvancing = true;
          window.setTimeout(function () {
            isAdvancing = false;
            if (state.status === 'active') {
              renderStep(step + 1);
            }
          }, 150);
        }
      }
    });
  }

  for (var c = 0; c < continueBtns.length; c++) {
    continueBtns[c].addEventListener('click', function () {
      if (state.status !== 'active') return;

      var step = Number(this.getAttribute('data-continue'));
      var chosen = state.pendingChoice[step];
      if (!chosen) return;

      state.answers['step_' + step] = chosen;

      if (step < 5) {
        renderStep(step + 1);
      }
    });
  }

  // ==================== INPUT VALIDATION & SANITIZATION ====================
  function showError(msg) {
    if (!formError) return;
    formError.textContent = msg;
    formError.hidden = false;
  }

  function clearError() {
    if (!formError) return;
    formError.textContent = '';
    formError.hidden = true;
    if (nameInput) nameInput.classList.remove('is-invalid');
    if (phoneWrap) phoneWrap.classList.remove('is-invalid');
  }

  if (nameInput) {
    nameInput.addEventListener('input', function () {
      // Allow letters (Latin, Cyrillic, Uzbek diacritics) and spaces only
      var cleaned = nameInput.value.replace(/[^A-Za-zÀ-žЎўҚқҒғҲҳ\u0400-\u04FF\s]/g, '');
      if (cleaned !== nameInput.value) {
        nameInput.value = cleaned;
      }
      clearError();
    });
  }

  if (phoneInput) {
    phoneInput.addEventListener('input', function () {
      var digits = phoneInput.value.replace(/\D/g, '');
      if (digits.indexOf('998') === 0 && digits.length > 9) {
        digits = digits.slice(3);
      }
      phoneInput.value = digits.slice(0, 9);
      clearError();
    });
  }

  // ==================== AMOCRM DIRECT DISPATCH ====================
  function buildAmoFormData(payload) {
    var fd = new FormData();
    var tz = 'Asia/Tashkent';
    try {
      tz = Intl.DateTimeFormat().resolvedOptions().timeZone || tz;
    } catch (e) {}

    fd.append('form_id', AMO_CONFIG.formId);
    fd.append('hash', AMO_CONFIG.hash);
    fd.append('user_origin', JSON.stringify({
      datetime: new Date().toString(),
      timezone: tz,
      referer: document.referrer || ''
    }));

    // Step 1: Propiska (Toshkent shahri enum 214317 for qualified Tashkent responses)
    fd.append(AMO_CONFIG.fields.propiska, '214317');

    // Step 2: Age 21+, Ishonch/Imkon = Yo'q (214373), Bank overdue = Yoq (214351)
    fd.append(AMO_CONFIG.fields.age, '21+');
    fd.append(AMO_CONFIG.fields.ishonchImkon, '214373');
    fd.append(AMO_CONFIG.fields.prosrochka, '214351');

    // Step 3: Terms agreement = Ha
    fd.append(AMO_CONFIG.fields.termsAgree, 'Ha');

    // Step 4: MIB debt (214347 = Yoq, 214345 = Bor for <= 1 mln administrative fine)
    var mibEnum = payload.answers && payload.answers.step_4 === 'mib_1mln_gacha' ? '214345' : '214347';
    fd.append(AMO_CONFIG.fields.mib, mibEnum);

    // Step 5: Contact info
    fd.append(AMO_CONFIG.fields.name, payload.name);
    fd.append(AMO_CONFIG.fields.phone, payload.phone);

    return fd;
  }

  function sendLeadPayload(payload) {
    var formData = buildAmoFormData(payload);

    // sendBeacon survives immediate redirect to thanks.html reliably
    try {
      if (typeof navigator.sendBeacon === 'function' && navigator.sendBeacon(AMO_CONFIG.endpoint, formData)) {
        return;
      }
    } catch (e) {}

    try {
      window.fetch(AMO_CONFIG.endpoint, {
        method: 'POST',
        body: formData,
        mode: 'no-cors',
        keepalive: true
      }).catch(function () {});
    } catch (e) {}
  }

  // ==================== SUBMIT ====================
  if (leadForm) {
    leadForm.addEventListener('submit', function (e) {
      e.preventDefault();
      if (state.status !== 'active') return;

      // Honeypot check
      if (websiteInput && websiteInput.value.trim() !== '') {
        redirectToThanks();
        return;
      }

      if (isSubmittedWithin24h()) {
        redirectToThanks();
        return;
      }

      var trimmedName = (nameInput.value || '').trim().replace(/\s+/g, ' ');
      var digits = (phoneInput.value || '').replace(/\D/g, '').slice(0, 9);
      var nameValid = trimmedName.length >= 4 && trimmedName.length <= 80 &&
        /^[A-Za-zÀ-žЎўҚқҒғҲҳ\u0400-\u04FF ]+$/.test(trimmedName);
      var phoneValid = /^[0-9]{9}$/.test(digits);

      clearError();
      if (!nameValid || !phoneValid) {
        if (!nameValid && nameInput) nameInput.classList.add('is-invalid');
        if (!phoneValid && phoneWrap) phoneWrap.classList.add('is-invalid');
        showError('Ismingiz kamida 4 ta harfdan iborat bo‘lsin. Telefon raqamingizni to‘liq kiriting.');
        return;
      }

      submitBtn.disabled = true;
      if (submitBtnText) submitBtnText.textContent = 'Yuborilmoqda…';

      var nowTs = Date.now();
      var payload = {
        name: trimmedName,
        phone: '+998' + digits,
        answers: state.answers,
        submitted_at: new Date(nowTs).toISOString(),
        page_url: window.location.href
      };

      lsSet(STORAGE_KEYS.submittedAt, String(nowTs));
      ssSet(STORAGE_KEYS.submittedAt, String(nowTs));
      setCookie(COOKIE_KEYS.submittedAt, String(nowTs), 1);

      saveProgress({
        status: 'submitted',
        step: 5,
        answers: state.answers
      });

      sendLeadPayload(payload);
      // Standalone thanks.html fires Meta Pixel Lead strictly ONCE
      redirectToThanks();
    });
  }

  // ==================== INIT ====================
  function init() {
    lockHistoryNavigation();

    if (ssGet(STORAGE_KEYS.viewContentSent) !== '1') {
      ssSet(STORAGE_KEYS.viewContentSent, '1');
      safeFbq('track', 'ViewContent');
    }

    var saved = readProgress();
    if (ENABLE_DISQUAL_LOCK && saved && saved.status === 'closed') {
      if (saved.answers) state.answers = saved.answers;
      showClosed(saved.answers && saved.answers.disqual_reason, false);
      return;
    }

    if (isSubmittedWithin24h()) {
      redirectToThanks();
      return;
    }

    var startStep = 1;
    if (saved && saved.answers) state.answers = saved.answers;
    if (saved && saved.status === 'active' && typeof saved.step === 'number' && saved.step >= 1 && saved.step <= 5) {
      startStep = saved.step;
    }
    renderStep(startStep);
  }

  init();
})();
