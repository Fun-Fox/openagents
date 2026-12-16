"""Fingerprint hardening for the local Playwright Chromium.

Self-hosted deployments render pages with a Chromium inside the backend
container instead of BrowserFabric's managed fleet. Out of the box that
browser is easy to tell apart from a real one: `HeadlessChrome` in the UA,
`navigator.webdriver === true`, no `window.chrome`, no plugins, an empty
language list, a software-only WebGL renderer. Sites with bot protection
(Baidu's slider, so far the common one on this deployment) turn that into a
challenge page within one request.

This module collects what has to change:

* `LAUNCH_ARGS` / `IGNORE_DEFAULT_ARGS` — kill the automation switch and the
  `--enable-automation` infobar Playwright passes by default.
* `CONTEXT_OPTIONS` — a plausible desktop UA, viewport, locale, timezone and
  Accept-Language, so the JS-visible and header-visible stories agree.
* `INIT_SCRIPT` — runs before any page script and patches the properties
  detection scripts read.

It is best-effort, not a guarantee: a site that wants to challenge can still
challenge. What it buys is that the browser no longer *announces* itself, so
the common passive checks pass and a human can take over the tab when a slider
does appear.
"""

import os

# Playwright injects --enable-automation itself; keeping it would leave the
# "controlled by automated software" banner and the webdriver flag in place.
IGNORE_DEFAULT_ARGS = ["--enable-automation"]

LAUNCH_ARGS = [
    # Removes the Blink-side AutomationControlled feature that turns
    # navigator.webdriver on in the first place.
    "--disable-blink-features=AutomationControlled",
    # Ordinary-user first-run state: no welcome tab, no default-browser prompt.
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-infobars",
    # Chromium's default locale for the UI and for navigator.language.
    "--lang=zh-CN",
    "--window-size=1440,900",
    # Containers usually cap /dev/shm at 64 MB; without this Chromium crashes
    # on image-heavy pages.
    "--disable-dev-shm-usage",
]


def user_agent() -> str:
    """A current stable desktop Chrome on Windows.

    Kept in one place: the UA string, the `sec-ch-ua` hints and the platform
    values exposed to JS all have to describe the same machine, or the spoof is
    itself the anomaly.
    """
    return os.environ.get(
        "BROWSER_USER_AGENT",
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/160.0.0.0 Safari/537.36",
    )


def context_options() -> dict:
    return {
        "user_agent": user_agent(),
        "viewport": {"width": 1440, "height": 900},
        "screen": {"width": 1600, "height": 900},
        "device_scale_factor": 1,
        "is_mobile": False,
        "has_touch": False,
        "locale": "zh-CN",
        "timezone_id": os.environ.get("BROWSER_TIMEZONE", "Asia/Shanghai"),
        "color_scheme": "light",
        "extra_http_headers": {
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
            # Client Hints must match the spoofed UA (Windows + Chrome 160).
            "sec-ch-ua": '"Chromium";v="160", "Google Chrome";v="160", "Not;A=Brand";v="24"',
            "sec-ch-ua-mobile": "?0",
            "sec-ch-ua-platform": '"Windows"',
        },
    }


# Runs in every frame before page scripts. Detection libraries read these
# properties directly; each patch keeps the descriptor shape a native one has
# (a plain assignment shows up as an own property and is itself a tell).
INIT_SCRIPT = r"""
(() => {
  const define = (obj, prop, value) => {
    try {
      Object.defineProperty(obj, prop, { get: () => value, configurable: true });
    } catch (e) {}
  };

  // 1. webdriver: the single most-checked flag.
  try {
    Object.defineProperty(Navigator.prototype, 'webdriver', {
      get: () => undefined, configurable: true,
    });
  } catch (e) {}

  // 2. Real Chrome always has a window.chrome object with runtime/loadTimes.
  if (!window.chrome) {
    Object.defineProperty(window, 'chrome', { value: {}, configurable: true });
  }
  if (window.chrome && !window.chrome.runtime) {
    window.chrome.runtime = {
      connect: function () {}, sendMessage: function () {},
      onMessage: { addListener: function () {}, removeListener: function () {} },
    };
  }
  if (window.chrome && !window.chrome.loadTimes) {
    window.chrome.loadTimes = function () {
      const now = performance.now() / 1000;
      return {
        requestTime: now, startLoadTime: now, commitLoadTime: now,
        finishDocumentLoadTime: now, finishLoadTime: now,
        firstPaintTime: now, firstPaintAfterLoadTime: 0,
        navigationType: 'Other', wasFetchedViaSpdy: true,
        wasNpnNegotiated: true, npnNegotiatedProtocol: 'h2',
        wasAlternateProtocolAvailable: false, connectionInfo: 'h2',
      };
    };
  }

  // 3. Plugins and mimeTypes: headless reports empty arrays.
  const mimeTypes = [
    { type: 'application/pdf', suffixes: 'pdf', description: 'Portable Document Format' },
    { type: 'text/pdf', suffixes: 'pdf', description: 'Portable Document Format' },
  ];
  const plugins = [{
    name: 'PDF Viewer', filename: 'internal-pdf-viewer',
    description: 'Portable Document Format', length: mimeTypes.length,
  }];
  mimeTypes.forEach((m, i) => {
    m.enabledPlugin = plugins[0];
    plugins[0][i] = m;
  });
  define(Navigator.prototype, 'plugins', plugins);
  define(Navigator.prototype, 'mimeTypes', mimeTypes);

  // 4. Languages / platform / hardware hints.
  define(Navigator.prototype, 'languages', ['zh-CN', 'zh', 'en']);
  define(Navigator.prototype, 'language', 'zh-CN');
  define(Navigator.prototype, 'platform', 'Win32');
  define(Navigator.prototype, 'hardwareConcurrency', 8);
  define(Navigator.prototype, 'deviceMemory', 8);
  define(Navigator.prototype, 'maxTouchPoints', 0);
  try {
    navigator.vendor; // no-op read to keep the getter path warm
    define(Navigator.prototype, 'vendor', 'Google Inc.');
  } catch (e) {}

  // 5. WebGL: headless exposes SwiftShader, which is a strong signal. Report a
  //    normal Intel/ANGLE pair instead, on both WebGL1 and WebGL2.
  const spoofGL = (proto) => {
    if (!proto) return;
    const original = proto.getParameter;
    proto.getParameter = function (p) {
      // 37445 UNMASKED_VENDOR_WEBGL, 37446 UNMASKED_RENDERER_WEBGL
      if (p === 37445) return 'Intel Inc.';
      if (p === 37446) {
        return 'ANGLE (Intel, Intel(R) UHD Graphics 630 Direct3D11 vs_5_0 ps_5_0, D3D11)';
      }
      return original.apply(this, arguments);
    };
  };
  spoofGL(window.WebGLRenderingContext && WebGLRenderingContext.prototype);
  spoofGL(window.WebGL2RenderingContext && WebGL2RenderingContext.prototype);

  // 6. Notification permission: headless reports "denied" before any prompt,
  //    which a fresh real profile never does.
  try {
    Object.defineProperty(Notification, 'permission', {
      get: () => 'default', configurable: true,
    });
  } catch (e) {}
  try {
    const perms = navigator.permissions;
    if (perms && perms.query) {
      const q = perms.query.bind(perms);
      perms.query = function (params) {
        if (params && params.name === 'notifications') {
          return Promise.resolve({ state: Notification.permission, onchange: null });
        }
        return q(params);
      };
    }
  } catch (e) {}

  // 7. mediaDevices: an empty device list is headless-specific.
  try {
    if (navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) {
      const orig = navigator.mediaDevices.enumerateDevices.bind(navigator.mediaDevices);
      navigator.mediaDevices.enumerateDevices = () =>
        orig().then((devices) => (devices && devices.length
          ? devices
          : [
              { deviceId: 'default', kind: 'audioinput', label: '', groupId: 'default' },
              { deviceId: 'default', kind: 'videoinput', label: '', groupId: 'default' },
              { deviceId: 'default', kind: 'audiooutput', label: '', groupId: 'default' },
            ]));
    }
  } catch (e) {}

  // 8. iframes see their own Navigator; keep the flag off there too.
  try {
    Object.defineProperty(Window.prototype, 'chrome', {
      get: () => window.chrome, configurable: true,
    });
  } catch (e) {}
})();
"""
