/* Форма отклика на вакансию (/careers/<вакансия>, /en/careers/<вакансия>).
 *
 * Отправка — multipart/form-data на адрес из data-endpoint формы (публичная дверь api:
 * https://APP_HOST/api/mori/careers/apply, CORS открыт только origin'у лендинга). Дальше
 * отклик уходит в рабочий чат найма в Telegram; сайт ничего не хранит.
 *
 * Проверки здесь — для удобства человека, а не защита: сервер проверяет всё заново (тип файла —
 * по содержимому, а не по расширению). Сообщения — свои, по коду отказа: технических деталей
 * человек не видит. Язык — из <html lang>.
 */
(function () {
  'use strict';
  var form = document.getElementById('apply-form');
  if (!form) return;

  var EN = (document.documentElement.lang || '').slice(0, 2) === 'en';
  var MAX_BYTES = 10 * 1024 * 1024;
  var EXT = /\.(pdf|docx?|rtf|txt)$/i;
  var HANDLE = /^[A-Za-z][A-Za-z0-9_]{4,31}$/;
  var EMAIL = /^[^@\s<>"',;]{1,64}@[^@\s<>"',;]{1,189}\.[^@\s<>"',;]{1,63}$/;

  var T = EN ? {
    no_name: 'Please enter your name.',
    no_contact: 'Leave your Telegram or email — at least one.',
    bad_telegram: 'Check your Telegram username, e.g. @username.',
    bad_email: 'Check your email address.',
    bad_link: 'The link must be a web address, e.g. https://github.com/username.',
    no_resume: 'Please attach your CV.',
    bad_file: 'The CV must be a PDF, DOC, DOCX, RTF or TXT file.',
    file_too_big: 'The CV file must be no larger than 10 MB.',
    no_consent: 'Please agree to the processing of personal data.',
    too_many_attempts: 'Too many attempts. Please try again in an hour.',
    failed: 'We could not send your application. Please try again in a minute.',
    offline: 'No connection to the server. Check your internet connection and try again.',
    timeout: 'The server is taking too long to respond. Your application may have been sent — please wait a few minutes before sending it again.',
    busy: 'Too many applications right now. Please try again in a minute.',
    slow_upload: 'The file took too long to upload. Please try again on a better connection.',
    fix: 'Please check the highlighted fields.',
    sending: 'Sending…',
    pick: 'Choose a file or drop it here'
  } : {
    no_name: 'Укажите имя.',
    no_contact: 'Оставьте Telegram или почту — хотя бы что-то одно.',
    bad_telegram: 'Проверьте ник в Telegram — например, @username.',
    bad_email: 'Проверьте адрес почты.',
    bad_link: 'Ссылка должна быть адресом сайта — например, https://github.com/username.',
    no_resume: 'Приложите резюме.',
    bad_file: 'Резюме — файл PDF, DOC, DOCX, RTF или TXT.',
    file_too_big: 'Файл резюме — не больше 10 МБ.',
    no_consent: 'Нужно согласие на обработку персональных данных.',
    too_many_attempts: 'Слишком много попыток. Попробуйте через час.',
    failed: 'Не удалось отправить отклик. Попробуйте ещё раз через минуту.',
    offline: 'Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.',
    timeout: 'Сервер долго не отвечает. Возможно, отклик уже ушёл — подождите несколько минут, прежде чем отправлять повторно.',
    busy: 'Сейчас много откликов. Попробуйте через минуту.',
    slow_upload: 'Файл загружался слишком долго. Попробуйте ещё раз при более стабильной связи.',
    fix: 'Проверьте отмеченные поля.',
    sending: 'Отправляем…',
    pick: 'Выберите файл или перетащите его сюда'
  };

  // Код отказа → поле, у которого показать ошибку.
  var FIELD = {
    no_name: 'name', bad_telegram: 'telegram', bad_email: 'email', no_contact: 'telegram',
    bad_link: 'link', no_resume: 'resume', bad_file: 'resume', file_too_big: 'resume',
    no_consent: 'consent'
  };

  var file = form.querySelector('input[type=file]');
  var drop = form.querySelector('.drop');
  var dropName = form.querySelector('.drop .name');
  var status = form.querySelector('.status');
  var button = form.querySelector('button[type=submit]');
  var done = document.getElementById('apply-done');

  function handle(raw) {
    var s = String(raw || '').trim();
    var m = s.match(/^(?:https?:\/\/)?(?:t|telegram)\.me\/([^\/?#\s]+)\/?$/i);
    if (m) s = m[1];
    else if (s.charAt(0) === '@') s = s.slice(1);
    return HANDLE.test(s) ? s : null;
  }

  function errBox(name) { return form.querySelector('[data-err="' + name + '"]'); }

  function setError(name, text) {
    var box = errBox(name);
    if (box) box.textContent = text || '';
    var el = name === 'resume' ? drop : form.elements[name];
    if (el && el.setAttribute) {
      if (text) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
    }
  }

  function clearErrors() {
    ['name', 'telegram', 'email', 'link', 'resume', 'consent'].forEach(function (n) { setError(n, ''); });
    status.textContent = '';
    status.classList.remove('bad');
  }

  function showFile() {
    var f = file.files && file.files[0];
    dropName.textContent = f ? f.name : T.pick;
    dropName.classList.toggle('picked', !!f);
    setError('resume', '');
  }

  file.addEventListener('change', showFile);
  ['dragenter', 'dragover'].forEach(function (ev) {
    drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); });
  });
  ['dragleave', 'drop'].forEach(function (ev) {
    drop.addEventListener(ev, function () { drop.classList.remove('over'); });
  });
  drop.addEventListener('drop', function (e) {
    e.preventDefault();
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
      try { file.files = e.dataTransfer.files; } catch (x) { return; }
      showFile();
    }
  });

  function check() {
    var bad = {};
    var el = form.elements;
    if (!el.name.value.trim()) bad.name = T.no_name;
    var tg = el.telegram.value.trim();
    var email = el.email.value.trim();
    if (!tg && !email) bad.telegram = T.no_contact;
    if (tg && !handle(tg)) bad.telegram = T.bad_telegram;
    if (email && !EMAIL.test(email)) bad.email = T.bad_email;
    var link = el.link.value.trim();
    if (link && (/\s/.test(link) || (/^[a-z][a-z0-9+.-]*:/i.test(link) && !/^https?:\/\//i.test(link)))) {
      bad.link = T.bad_link;
    }
    var f = file.files && file.files[0];
    if (!f) bad.resume = T.no_resume;
    else if (f.size > MAX_BYTES) bad.resume = T.file_too_big;
    else if (!EXT.test(f.name)) bad.resume = T.bad_file;
    if (!el.consent.checked) bad.consent = T.no_consent;
    return bad;
  }

  function fail(code) {
    var field = FIELD[code];
    if (field) {
      setError(field, T[code]);
      status.textContent = T.fix;
    } else {
      status.textContent = T[code] || T.failed;
    }
    status.classList.add('bad');
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    clearErrors();
    var bad = check();
    var names = Object.keys(bad);
    if (names.length) {
      names.forEach(function (n) { setError(n, bad[n]); });
      status.textContent = T.fix;
      status.classList.add('bad');
      var first = names[0] === 'resume' ? file : form.elements[names[0]];
      if (first && first.focus) first.focus();
      return;
    }

    var data = new FormData(form);
    var tg = handle(form.elements.telegram.value);
    data.set('telegram', tg ? '@' + tg : '');
    button.disabled = true;
    status.textContent = T.sending;

    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    // 3 минуты: загрузка 10 МБ с мобильного канала сама занимает минуту, дальше api ждёт
    // платежи и Telegram. Прервали по таймеру — честно говорим, что отклик мог уйти.
    var timedOut = false;
    var timer = ctrl ? setTimeout(function () { timedOut = true; ctrl.abort(); }, 180000) : null;
    fetch(form.getAttribute('data-endpoint'), {
      method: 'POST', body: data, mode: 'cors', credentials: 'omit',
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (body) {
        if (r.ok && body && body.ok) {
          form.hidden = true;
          done.hidden = false;
          done.focus();
          return;
        }
        var code = body && body.detail && body.detail.code;
        if (r.status === 413) code = 'file_too_big';
        fail(code || 'failed');
      });
    }, function () {
      fail(timedOut ? 'timeout' : 'offline');
    }).then(function () {
      if (timer) clearTimeout(timer);
      button.disabled = false;
      if (status.textContent === T.sending) status.textContent = '';
    });
  });
})();
