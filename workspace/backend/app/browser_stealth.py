"""Fingerprint hardening for the local Playwright Chromium.

Self-hosted deployments render pages with a Chromium inside the backend
container instead of BrowserFabric's managed fleet. Out of the box that
browser is easy to tell apart from a real one: `HeadlessChrome` in the UA,
`navigator.webdriver === true`, no `window.chrome`, no plugins, an empty
language list, a SwiftShader WebGL renderer, and a `userAgentData` still
reporting the container's Linux platform.

This module collects what has to change:

* `LAUNCH_ARGS` / `IGNORE_DEFAULT_ARGS` — kill the automation switch, the
  `--enable-automation` infobar, and WebRTC's local-IP leak.
* `context_options()` — a plausible desktop UA, viewport, locale, timezone and
  Accept-Language, so the JS-visible and header-visible stories agree.
* `INIT_SCRIPT` — runs before any page script and patches what detection
  scripts read. It must stay *internally consistent*: UA, Client Hints,
  `userAgentData`, platform and WebGL all describe the same Windows machine,
  because a mismatch is itself the anomaly.
* `profile_dir()` — an optional persistent profile, so cookies and storage
  survive a container restart like a real installation.

It is best-effort, not a guarantee: a site that wants to challenge still can.
What this buys is that the browser no longer *announces* itself, so passive
checks pass and a human can take over when a slider does appear.
"""

import os
import tempfile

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
    # WebRTC would otherwise advertise the container's private IP over UDP,
    # which both leaks the host and contradicts the proxy the traffic uses.
    "--webrtc-ip-handling-policy=disable_non_proxied_udp",
    # Headless/offscreen rendering defaults to a different colour profile.
    "--force-color-profile=srgb",
    # Occlusion calcs and the translate bubble are desktop-browser noise that
    # shows up oddly under Xvfb.
    "--disable-features=CalculateNativeWinOcclusion,Translate",
    "--no-pings",
]

CHROME_MAJOR = "160"


def user_agent() -> str:
    """A current stable desktop Chrome on Windows.

    Kept in one place: the UA string, the `sec-ch-ua` hints and the values in
    `INIT_SCRIPT` all have to describe the same machine.
    """
    return os.environ.get(
        "BROWSER_USER_AGENT",
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        f"(KHTML, like Gecko) Chrome/{CHROME_MAJOR}.0.0.0 Safari/537.36",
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
            "sec-ch-ua": (
                f'"Chromium";v="{CHROME_MAJOR}", "Google Chrome";v="{CHROME_MAJOR}", '
                '"Not;A=Brand";v="24"'
            ),
            "sec-ch-ua-mobile": "?0",
            "sec-ch-ua-platform": '"Windows"',
        },
    }


def profile_dir() -> str | None:
    """Optional on-disk profile.

    A real user's browser has cookies, localStorage, history and a warm cache;
    a brand-new context has none of that, which is itself a signal on repeat
    visits. Set BROWSER_PROFILE_DIR (default /data/browser-profile, the path the
    compose file mounts) to keep that state across restarts. Falling back to a
    temp dir still beats a fresh context per process.
    """
    if os.environ.get("BROWSER_PROFILE", "").lower() in ("0", "false", "no"):
        return None
    path = os.environ.get("BROWSER_PROFILE_DIR", "/data/browser-profile")
    try:
        os.makedirs(path, exist_ok=True)
        # Fail fast when the path exists but is not writable (read-only mount).
        probe = os.path.join(path, ".writable")
        with open(probe, "w", encoding="utf-8") as fh:
            fh.write("1")
        os.remove(probe)
        return path
    except Exception:
        fallback = os.path.join(tempfile.gettempdir(), "oa-browser-profile")
        try:
            os.makedirs(fallback, exist_ok=True)
            return fallback
        except Exception:
            return None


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

  const BRANDS = [
    { brand: 'Chromium', version: '160' },
    { brand: 'Google Chrome', version: '160' },
    { brand: 'Not;A=Brand', version: '24' },
  ];

  // 1. webdriver: the single most-checked flag.
  try {
    Object.defineProperty(Navigator.prototype, 'webdriver', {
      get: () => undefined, configurable: true,
    });
  } catch (e) {}

  // 2. Real Chrome always has a window.chrome object with runtime/loadTimes/
  //    csi/app. Detection reads these before touching anything else.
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
  if (window.chrome && !window.chrome.csi) {
    window.chrome.csi = function () {
      return { onloadT: Date.now(), startE: Date.now(), pageT: 0, tran: 15 };
    };
  }
  if (window.chrome && !window.chrome.app) {
    window.chrome.app = {
      isInstalled: false, InstallState: { DISABLED: 'disabled', INSTALLED: 'installed', NOT_INSTALLED: 'not_installed' },
      RunningState: { CANNOT_RUN: 'cannot_run', READY_TO_RUN: 'ready_to_run', RUNNING: 'running' },
      getDetails: function () { return null; },
      getIsInstalled: function () { return false; },
    };
  }

  // 3. Client Hints, JS side: a spoofed UA with Linux userAgentData is the
  //    most common way a "stealth" setup gives itself away.
  try {
    const uaData = {
      brands: BRANDS,
      mobile: false,
      platform: 'Windows',
      getHighEntropyValues: async function (hints) {
        const out = { brands: BRANDS, mobile: false, platform: 'Windows' };
        const all = {
          platformVersion: '15.0.0',
          architecture: 'x86',
          bitness: '64',
          model: '',
          uaFullVersion: '160.0.0.0',
          fullVersionList: BRANDS,
          wow64: false,
          formFactors: ['Desktop'],
        };
        (hints || []).forEach((h) => { if (h in all) out[h] = all[h]; });
        return out;
      },
      toJSON: function () { return { brands: BRANDS, mobile: false, platform: 'Windows' }; },
    };
    Object.defineProperty(Navigator.prototype, 'userAgentData', {
      get: () => uaData, configurable: true,
    });
  } catch (e) {}

  // 4. Plugins and mimeTypes: headless reports empty arrays.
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
  define(Navigator.prototype, 'pdfViewerEnabled', true);

  // 5. Languages / platform / hardware hints.
  define(Navigator.prototype, 'languages', ['zh-CN', 'zh', 'en']);
  define(Navigator.prototype, 'language', 'zh-CN');
  define(Navigator.prototype, 'platform', 'Win32');
  define(Navigator.prototype, 'hardwareConcurrency', 8);
  define(Navigator.prototype, 'deviceMemory', 8);
  define(Navigator.prototype, 'maxTouchPoints', 0);
  define(Navigator.prototype, 'vendor', 'Google Inc.');

  // 6. Window geometry: an offscreen window reports 0 for the outer size while
  //    innerWidth is set, which no real desktop does.
  try {
    const W = 1440, H = 900, CHROME_H = 87;
    if (!window.outerWidth) define(window, 'outerWidth', W);
    if (!window.outerHeight) define(window, 'outerHeight', H);
    if (!window.screenX) define(window, 'screenX', 0);
    if (!window.screenY) define(window, 'screenY', 0);
    if (!window.screenLeft) define(window, 'screenLeft', 0);
    if (!window.screenTop) define(window, 'screenTop', 0);
    define(window, 'devicePixelRatio', 1);
    define(window, 'screen', {
      width: 1600, height: 900, availWidth: 1600, availHeight: 900,
      colorDepth: 24, pixelDepth: 24, orientation: { type: 'landscape-primary', angle: 0 },
    });
    void CHROME_H;
  } catch (e) {}

  // 7. WebGL: headless exposes SwiftShader, which is a strong signal. Report a
  //    normal Intel/ANGLE pair on WebGL1 and WebGL2, including the masked
  //    VENDOR/RENDERER params (7936/7937), not just the unmasked extension.
  const spoofGL = (proto) => {
    if (!proto) return;
    const original = proto.getParameter;
    proto.getParameter = function (p) {
      if (p === 37445) return 'Google Inc. (Intel)';                       // UNMASKED_VENDOR_WEBGL
      if (p === 37446) {                                                   // UNMASKED_RENDERER_WEBGL
        return 'ANGLE (Intel, Intel(R) UHD Graphics 630 Direct3D11 vs_5_0 ps_5_0, D3D11)';
      }
      if (p === 7936) return 'WebKit';                                     // VENDOR
      if (p === 7937) return 'WebKit WebGL';                               // RENDERER
      return original.apply(this, arguments);
    };
  };
  spoofGL(window.WebGLRenderingContext && WebGLRenderingContext.prototype);
  spoofGL(window.WebGL2RenderingContext && WebGL2RenderingContext.prototype);

  // 8. Notification permission: headless reports "denied" before any prompt,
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
          return Promise.resolve({ state: 'default', onchange: null });
        }
        return q(params);
      };
    }
  } catch (e) {}

  // 9. mediaDevices: an empty device list is headless-specific.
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

  // 10. Network information: present in every desktop Chrome; some checks read
  //     it to tell a browsing session from a bot in a datacenter.
  try {
    if (!navigator.connection) {
      define(Navigator.prototype, 'connection', {
        effectiveType: '4g', rtt: 50, downlink: 10,
        saveData: false, type: 'wifi', onchange: null,
      });
    }
  } catch (e) {}

  // 11. iframes see their own Navigator; keep the flag off there too.
  try {
    Object.defineProperty(Window.prototype, 'chrome', {
      get: () => window.chrome, configurable: true,
    });
  } catch (e) {}
})();
"""
