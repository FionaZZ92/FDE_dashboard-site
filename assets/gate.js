/* Password gate for the published (encrypted) build.
 *
 * scripts/encrypt_site.py replaces each data file with
 *   window.FDE_SEALED = {v, iter, salt, iv, ct}     (AES-256-GCM, PBKDF2-SHA256 key)
 * This script asks for the password, derives the key in the browser and
 * decrypts; nothing secret is sent anywhere. The derived key (not the password)
 * is kept in sessionStorage, or localStorage with "Remember on this device".
 *
 *   FDE_GATE.unseal(blob) -> Promise<object>
 *   <script src="assets/gate.js" data-next="assets/app.js"> : unseal
 *       window.FDE_SEALED into window.FDE_DATA, then load data-next.
 */
(function () {
  "use strict";
  var STORE = "fde-key";
  var me = document.currentScript;
  var keyPromise = null;

  function b64(s) { var b = atob(s), a = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; }
  function unb64(buf) { var a = new Uint8Array(buf), s = ""; for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s); }

  function stored(salt) {
    var v = sessionStorage.getItem(STORE) || localStorage.getItem(STORE);
    if (!v) return null;
    try { v = JSON.parse(v); } catch (e) { return null; }
    return v.salt === salt ? v.key : null;
  }
  function forget() { sessionStorage.removeItem(STORE); localStorage.removeItem(STORE); keyPromise = null; }

  function importRaw(raw) { return crypto.subtle.importKey("raw", b64(raw), "AES-GCM", true, ["decrypt"]); }

  function derive(password, blob) {
    return crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"])
      .then(function (base) {
        return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: b64(blob.salt), iterations: blob.iter },
          base, { name: "AES-GCM", length: 256 }, true, ["decrypt"]);
      });
  }

  function decrypt(key, blob) {
    return crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(blob.iv) }, key, b64(blob.ct))
      .then(function (pt) { return JSON.parse(new TextDecoder().decode(pt)); });
  }

  /* ---- password form ---- */
  function ask(blob) {
    return new Promise(function (resolve) {
      var css = document.createElement("style");
      css.textContent =
        ".fde-gate{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;" +
        "background:#f6f7f9;font:15px/1.4 system-ui,-apple-system,'Segoe UI',sans-serif;color:#1d2433}" +
        ".fde-gate form{background:#fff;border:1px solid #dde1e8;border-radius:12px;padding:28px;width:min(340px,90vw);" +
        "box-shadow:0 4px 18px rgba(0,0,0,.06)}" +
        ".fde-gate h1{font-size:18px;margin:0 0 4px}.fde-gate p{margin:0 0 18px;color:#5b6475;font-size:13px}" +
        ".fde-gate input[type=password]{width:100%;box-sizing:border-box;padding:9px 11px;border:1px solid #c9ced8;" +
        "border-radius:8px;font:inherit;background:inherit;color:inherit}" +
        ".fde-gate label{display:flex;gap:6px;align-items:center;margin:12px 0 16px;font-size:13px;color:#5b6475}" +
        ".fde-gate button{width:100%;padding:9px;border:0;border-radius:8px;background:#1f6feb;color:#fff;font:inherit;" +
        "font-weight:600;cursor:pointer}.fde-gate button:disabled{opacity:.6;cursor:wait}" +
        ".fde-gate .err{color:#c62828;font-size:13px;min-height:18px;margin-top:10px}" +
        "@media (prefers-color-scheme:dark){.fde-gate{background:#0f1419;color:#e6e9ef}" +
        ".fde-gate form{background:#161b22;border-color:#30363d}.fde-gate p,.fde-gate label{color:#9aa4b2}" +
        ".fde-gate input[type=password]{border-color:#3b4350}.fde-gate .err{color:#ff7b72}}";
      var wrap = document.createElement("div");
      wrap.className = "fde-gate";
      wrap.innerHTML =
        '<form autocomplete="on"><h1>PRC FDE dashboard</h1><p>This site is password protected.</p>' +
        '<input type="text" name="username" value="fde" autocomplete="username" hidden>' +
        '<input type="password" name="password" placeholder="Password" autocomplete="current-password" required autofocus>' +
        '<label><input type="checkbox" name="remember"> Remember on this device</label>' +
        '<button type="submit">Unlock</button><div class="err" role="alert"></div></form>';
      document.head.appendChild(css);
      document.body.appendChild(wrap);
      var form = wrap.querySelector("form"), btn = form.querySelector("button"), err = form.querySelector(".err");
      form.password.focus();
      form.addEventListener("submit", function (ev) {
        ev.preventDefault();
        btn.disabled = true; err.textContent = "";
        var key;
        derive(form.password.value, blob)
          .then(function (k) { key = k; return decrypt(k, blob); })   // verifies the password
          .then(function () { return crypto.subtle.exportKey("raw", key); })
          .then(function (raw) {
            var v = JSON.stringify({ salt: blob.salt, key: unb64(raw) });
            (form.remember.checked ? localStorage : sessionStorage).setItem(STORE, v);
            wrap.remove(); css.remove();
            resolve(key);
          })
          .catch(function () { btn.disabled = false; err.textContent = "Wrong password."; form.password.select(); });
      });
    });
  }

  function getKey(blob) {
    if (!keyPromise) {
      var raw = stored(blob.salt);
      keyPromise = raw ? importRaw(raw) : ask(blob);
    }
    return keyPromise;
  }

  function unseal(blob) {
    if (!window.crypto || !crypto.subtle) return Promise.reject(new Error("This browser cannot decrypt the page (needs HTTPS and a modern browser)."));
    return getKey(blob).then(function (key) {
      return decrypt(key, blob).catch(function () {   // stale remembered key (password changed)
        forget();
        return getKey(blob).then(function (k) { return decrypt(k, blob); });
      });
    });
  }

  /* Project data files are published under opaque names,
   * projects/<first 20 hex of HMAC-SHA256(key, slug)>.js, so the public file
   * list does not reveal project names. window.FDE_SEALED (data.js, loaded first)
   * verifies the key before it is used. */
  function dataFile(slug) {
    var check = window.FDE_SEALED;
    return unseal(check)
      .then(function () { return getKey(check); })
      .then(function (k) { return crypto.subtle.exportKey("raw", k); })
      .then(function (raw) { return crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]); })
      .then(function (h) { return crypto.subtle.sign("HMAC", h, new TextEncoder().encode(slug)); })
      .then(function (sig) {
        var a = new Uint8Array(sig), hex = "";
        for (var i = 0; i < 10; i++) hex += ("0" + a[i].toString(16)).slice(-2);
        return "projects/" + hex + ".js";
      });
  }

  window.FDE_GATE = { unseal: unseal, forget: forget, dataFile: dataFile };

  /* overview page: decrypt data.js, then start the app */
  var next = me && me.getAttribute("data-next");
  if (next && window.FDE_SEALED) {
    var start = function () {
      unseal(window.FDE_SEALED).then(function (data) {
        window.FDE_DATA = data;
        var s = document.createElement("script");
        s.src = next;
        document.body.appendChild(s);
      }, function (e) { document.body.insertAdjacentHTML("beforeend", '<p style="padding:24px">' + e.message + "</p>"); });
    };
    document.body ? start() : document.addEventListener("DOMContentLoaded", start);
  }
})();
