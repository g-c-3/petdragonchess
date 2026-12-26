/* Pet Dragon — Android WebView bridge.
 * Makes the web page's blob downloads, Web Share calls and Screen Wake Lock
 * work inside the app. Does nothing in a normal browser (no AndroidBridge). */
(function () {
  'use strict';
  var P = window.AndroidBridge;
  if (!P || typeof P.postMessage !== 'function') return;

  // One text message per call: operation, then fields separated by newlines (text fields URI-encoded,
  // a file's base64 last). Mirrors AndroidBridge.kt (DECISIONS.md 25).
  function enc(s) { return encodeURIComponent(s == null ? '' : String(s)); }
  var B = {
    saveFile: function (name, mime, b64) { P.postMessage('saveFile\n' + enc(name) + '\n' + enc(mime) + '\n' + b64); },
    shareFile: function (name, mime, b64, text) {
      P.postMessage('shareFile\n' + enc(name) + '\n' + enc(mime) + '\n' + enc(text) + '\n' + b64);
    },
    shareText: function (title, text) { P.postMessage('shareText\n' + enc(title) + '\n' + enc(text)); },
    keepScreenOn: function (on) { P.postMessage('keepScreenOn\n' + (on ? '1' : '0')); },
    version: function () { P.postMessage('version'); },
    checkUpdate: function () { P.postMessage('checkUpdate'); },
    installUpdate: function () { P.postMessage('installUpdate'); }
  };

  function blobToBase64(blob) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(String(r.result).split(',')[1] || ''); };
      r.onerror = function () { reject(r.error); };
      r.readAsDataURL(blob);
    });
  }

  // 1) <a download href="blob:..."> clicks → save through Android MediaStore.
  var origClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    var href = this.href || '';
    if (this.hasAttribute('download') && (href.indexOf('blob:') === 0 || href.indexOf('data:') === 0)) {
      var name = this.getAttribute('download') || 'download';
      fetch(href)
        .then(function (r) { return r.blob(); })
        .then(function (b) {
          return blobToBase64(b).then(function (b64) {
            B.saveFile(name, b.type || 'application/octet-stream', b64);
          });
        })
        .catch(function (e) { console.error('Android save failed', e); });
      return;
    }
    return origClick.apply(this, arguments);
  };

  // 2) Web Share API → native share sheet.
  function defineOnNavigator(name, fn) {
    try { Object.defineProperty(navigator, name, { value: fn, configurable: true, writable: true }); }
    catch (e) { try { navigator[name] = fn; } catch (e2) {} }
  }
  defineOnNavigator('canShare', function (data) {
    return !!data && (!!data.text || !!data.title || !!data.url || (data.files && data.files.length > 0));
  });
  defineOnNavigator('share', function (data) {
    data = data || {};
    var text = [data.text, data.url].filter(Boolean).join('\n');
    var title = data.title || '';
    if (data.files && data.files.length) {
      var f = data.files[0];
      return blobToBase64(f).then(function (b64) {
        B.shareFile(f.name || 'share', f.type || 'application/octet-stream', b64, text);
      });
    }
    B.shareText(title, text);
    return Promise.resolve();
  });

  // 3) Screen Wake Lock → FLAG_KEEP_SCREEN_ON.
  if (!('wakeLock' in navigator)) {
    defineOnNavigator('wakeLock', {
      request: function () {
        B.keepScreenOn(true);
        var listeners = [];
        var sentinel = {
          released: false,
          type: 'screen',
          addEventListener: function (t, cb) { if (t === 'release') listeners.push(cb); },
          removeEventListener: function () {},
          release: function () {
            if (!sentinel.released) {
              sentinel.released = true;
              B.keepScreenOn(false);
              listeners.forEach(function (cb) { try { cb(); } catch (e) {} });
            }
            return Promise.resolve();
          }
        };
        return Promise.resolve(sentinel);
      }
    });
  }

  // 4) Update card: the header title opens it (replaces the page's reload action, DECISIONS.md 22).
  {
    (function () {
      var card, btn, msg, bar, fill, ver, avail = null, working = false, version = '', updatesOn = false;
      function markLogo() { var l = document.querySelector('span.logo'); if (l && updatesOn) l.title = 'Update'; }
      window.pdVersion = function (v, on) { version = v; updatesOn = !!on; markLogo(); if (ver) ver.textContent = 'v' + v; };
      B.version();
      var GHOST = 'background:transparent;border:1px solid var(--border);color:var(--text-muted);';

      function setBtn(text, enabled, tap) {
        btn.textContent = text;
        btn.disabled = !enabled;
        btn.style.opacity = enabled ? '' : '0.6';
        btn.style.cursor = enabled ? 'pointer' : 'default';
        btn._tap = tap || null;
      }
      function check() { B.checkUpdate(); }
      function install() { B.installUpdate(); }
      function availLabel() { return 'v' + avail.current + ' \u2192 v' + avail.latest; }
      function idle() { setBtn(avail ? availLabel() : 'Check for update', true, avail ? install : check); }

      window.pdUpdate = function (s) {
        if (!card) return;
        bar.style.display = 'none';
        msg.textContent = '';
        working = false;
        switch (s.state) {
          case 'checking': working = true; setBtn('Checking\u2026', false); break;
          case 'uptodate': avail = null; setBtn('Up to date \u2713', false); break;
          case 'none': avail = null; msg.textContent = 'No release published yet.'; idle(); break;
          case 'available': avail = s; msg.textContent = 'Tap to download and install.'; idle(); break;
          case 'downloading':
            working = true; bar.style.display = 'block'; fill.style.width = s.percent + '%';
            setBtn('Downloading ' + s.percent + '%', false); break;
          case 'installing':
          case 'confirm':
            working = true; msg.textContent = 'Confirm in the Android install screen.'; setBtn('Installing\u2026', false); break;
          case 'permission':
            msg.textContent = 'Allow installs for Pet Dragon in the screen that opened, then tap again.'; idle(); break;
          case 'done': msg.textContent = 'Updated.'; setBtn('Done', false); break;
          default: msg.textContent = s.message || 'Something went wrong.'; idle();
        }
      };

      function build() {
        var ov = document.createElement('div');
        ov.className = 'setup-overlay hidden';
        ov.innerHTML =
          '<div class="setup-modal" role="dialog" aria-label="Update">' +
          '<h2>Update</h2>' +
          '<div class="setup-step"><div class="setup-step-label" style="text-align:center">Installed</div>' +
          '<div class="upd-ver" style="text-align:center;font-family:\'DM Mono\',monospace;font-size:1.15rem;color:var(--text)"></div></div>' +
          '<div class="upd-msg" style="min-height:1.2em;text-align:center;font-size:0.85rem;color:var(--text-muted)"></div>' +
          '<div class="upd-bar" style="display:none;height:6px;border-radius:3px;background:rgba(255,255,255,0.1);overflow:hidden">' +
          '<div class="upd-fill" style="height:100%;width:0;background:var(--accent);transition:width 0.15s"></div></div>' +
          '<button class="setup-start-btn upd-btn"></button>' +
          '<button class="setup-start-btn upd-close" style="' + GHOST + '">Close</button>' +
          '</div>';
        document.body.appendChild(ov);
        card = ov;
        ver = ov.querySelector('.upd-ver');
        msg = ov.querySelector('.upd-msg');
        bar = ov.querySelector('.upd-bar');
        fill = ov.querySelector('.upd-fill');
        btn = ov.querySelector('.upd-btn');
        btn.addEventListener('click', function () { if (btn._tap) btn._tap(); });
        ov.querySelector('.upd-close').addEventListener('click', close);
        ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
      }
      function open() {
        if (!card) build();
        ver.textContent = version ? 'v' + version : '';
        B.version();
        if (!working) { msg.textContent = ''; bar.style.display = 'none'; idle(); }
        card.classList.remove('hidden');
      }
      function close() { card.classList.add('hidden'); }

      document.addEventListener('click', function (e) {
        var t = e.target;
        if (updatesOn && t && t.closest && t.closest('span.logo')) {
          e.preventDefault();
          e.stopPropagation();
          open();
        }
      }, true);
      document.addEventListener('DOMContentLoaded', markLogo);
    })();
  }
})();

// The phone's Back button (DECISIONS.md 88, 89). A layer on top closes; then Back switches between the board and
// the New Game card. Two quick ones starting there answer 'leave', and the app goes to the background.
(function () {
  var QUICK = 700; // milliseconds
  var last = 0;    // when Back was last pressed on the board or the card
  var byId = function (id) { return document.getElementById(id); };
  var shown = function (id) { var e = byId(id); return !!e && e.classList.contains('show'); };

  function closeLayer(setup, modal, history) {
    if (shown('share-modal-overlay')) { closeShareCard(); return true; }
    var update = document.querySelector('.setup-overlay:not(#setup-overlay):not(.hidden)');
    if (update) { update.classList.add('hidden'); return true; }
    if (byId('pd-info') && !byId('pd-info').hidden) { byId('pd-info').querySelector('.pd-round').click(); return true; }
    if (history && !history.hidden) { history.hidden = true; return true; }
    if (shown('rigger-overlay')) { byId('rigger-overlay').classList.remove('show'); return true; }
    if (document.querySelector('.picker-overlay.show')) { closePickers(); return true; }
    if (shown('resign-confirm')) { cancelResign(); return true; }
    if (!setup.classList.contains('hidden')) {
      if (!modal.classList.contains('ch-picking')) { // the level screen
        if (byId('setup-time-panel').classList.contains('open')) byId('setup-time-row').click();
        else modal.classList.add('ch-picking');
        return true;
      }
    } else if (window.pdIsReplay && window.pdIsReplay() && history) { // a replay goes back to its list
      newGame();
      modal.classList.add('ch-picking');
      history.hidden = false;
      return true;
    }
    return false;
  }

  window.pdBack = function () {
    var setup = byId('setup-overlay');
    if (window.pdBackup && window.pdBackup.close()) { last = 0; return true; }
    if (!setup || !window.pdCloseCard) return 'leave';
    var modal = setup.querySelector('.setup-modal');
    if (closeLayer(setup, modal, byId('ch-history'))) { last = 0; return true; }
    var onCard = !setup.classList.contains('hidden');
    var now = Date.now();
    var twice = now - last < QUICK;
    last = twice ? 0 : now;
    if (onCard) { if (window.pdHasBoard()) window.pdCloseCard(); }
    else if (!twice) { newGame(); modal.classList.add('ch-picking'); }
    return twice ? 'leave' : true; // after leaving, the app reopens on the board
  };
})();
