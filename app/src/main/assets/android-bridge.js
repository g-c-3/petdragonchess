/* Pet Dragon — Android WebView bridge.
 * Makes the web page's blob downloads, Web Share calls and Screen Wake Lock
 * work inside the app. Does nothing in a normal browser (no AndroidBridge). */
(function () {
  'use strict';
  var B = window.AndroidBridge;
  if (!B) return;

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
})();
