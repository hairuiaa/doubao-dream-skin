import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const VERSION = "0.1.0";
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

function parseArgs(argv) {
  const options = { mode: "watch", port: 9461, timeoutMs: 30000, screenshot: null, reload: false, assetsDir: null };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--port") options.port = Number(argv[++index]);
    else if (arg === "--once") options.mode = "once";
    else if (arg === "--watch") options.mode = "watch";
    else if (arg === "--verify") options.mode = "verify";
    else if (arg === "--remove") options.mode = "remove";
    else if (arg === "--inspect-dom") options.mode = "inspect";
    else if (arg === "--check-payload") options.mode = "check";
    else if (arg === "--timeout-ms") options.timeoutMs = Number(argv[++index]);
    else if (arg === "--screenshot") options.screenshot = path.resolve(argv[++index]);
    else if (arg === "--reload") options.reload = true;
    else if (arg === "--assets-dir") options.assetsDir = path.resolve(argv[++index]);
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (!Number.isInteger(options.port) || options.port < 1024 || options.port > 65535) {
    throw new Error(`Invalid port: ${options.port}`);
  }
  if (!Number.isFinite(options.timeoutMs) || options.timeoutMs < 250 || options.timeoutMs > 120000) {
    throw new Error(`Invalid timeout: ${options.timeoutMs}`);
  }
  return options;
}

function validatedDebuggerUrl(target, port) {
  const url = new URL(target.webSocketDebuggerUrl);
  if (url.protocol !== "ws:" || !LOOPBACK_HOSTS.has(url.hostname) || Number(url.port) !== port) {
    throw new Error(`Rejected non-loopback CDP WebSocket URL: ${url.href}`);
  }
  return url.href;
}

class CdpSession {
  constructor(target, port) {
    this.target = target;
    this.ws = new WebSocket(validatedDebuggerUrl(target, port));
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    this.closed = false;
  }

  async open() {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("CDP WebSocket open timed out")), 5000);
      this.ws.addEventListener("open", () => { clearTimeout(timeout); resolve(); }, { once: true });
      this.ws.addEventListener("error", () => { clearTimeout(timeout); reject(new Error("CDP WebSocket open failed")); }, { once: true });
    });
    this.ws.addEventListener("message", (event) => this.onMessage(event));
    this.ws.addEventListener("close", () => {
      this.closed = true;
      for (const waiter of this.pending.values()) {
        clearTimeout(waiter.timeout);
        waiter.reject(new Error("CDP socket closed"));
      }
      this.pending.clear();
    });
    await this.send("Runtime.enable");
    await this.send("Page.enable");
    await this.send("Page.setBypassCSP", { enabled: true });
    return this;
  }

  onMessage(event) {
    const message = JSON.parse(String(event.data));
    if (message.id) {
      const waiter = this.pending.get(message.id);
      if (!waiter) return;
      clearTimeout(waiter.timeout);
      this.pending.delete(message.id);
      if (message.error) waiter.reject(new Error(`${message.error.message} (${message.error.code})`));
      else waiter.resolve(message.result);
      return;
    }
    for (const listener of this.listeners.get(message.method) ?? []) listener(message.params ?? {});
  }

  on(method, listener) {
    const listeners = this.listeners.get(method) ?? [];
    listeners.push(listener);
    this.listeners.set(method, listeners);
  }

  send(method, params = {}) {
    if (this.closed) return Promise.reject(new Error("CDP session is closed"));
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP command timed out: ${method}`));
      }, 10000);
      this.pending.set(id, { resolve, reject, timeout });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const result = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: false,
    });
    if (result.exceptionDetails) {
      const detail = result.exceptionDetails.exception?.description ?? result.exceptionDetails.text;
      throw new Error(`Renderer evaluation failed: ${detail}`);
    }
    return result.result?.value;
  }

  close() {
    if (!this.closed) this.ws.close();
    this.closed = true;
  }
}

async function listTargets(port) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2000);
  try {
    const response = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: controller.signal });
    if (!response.ok) throw new Error(`CDP target list returned HTTP ${response.status}`);
    const targets = await response.json();
    return targets.filter((target) => {
      if (target.type !== "page" || !target.webSocketDebuggerUrl) return false;
      const targetUrl = String(target.url || "");
      if (!targetUrl.startsWith("doubao://doubao-chat/") && !targetUrl.startsWith("chrome://doubao-chat/")) return false;
      try {
        validatedDebuggerUrl(target, port);
        return true;
      } catch {
        return false;
      }
    });
  } finally {
    clearTimeout(timeout);
  }
}

async function probe(session) {
  return session.evaluate(`(() => {
    const text = document.body?.innerText || "";
    const doubaoUrl = (location.protocol === "doubao:" || location.protocol === "chrome:") && location.host === "doubao-chat";
    const signals = {
      newChat: text.includes("新对话"),
      browser: text.includes("AI 浏览器"),
      composer: Boolean(document.querySelector("textarea, [contenteditable='true']")),
    };
    return {
      href: location.href,
      title: document.title,
      signals,
      doubao: doubaoUrl && signals.newChat && (signals.browser || signals.composer),
    };
  })()`);
}

async function connectVerifiedTargets(port, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const targets = await listTargets(port);
      const sessions = [];
      for (const target of targets) {
        let session;
        try {
          session = await new CdpSession(target, port).open();
          const result = await probe(session);
          if (result?.doubao) sessions.push({ target, session, probe: result });
          else session.close();
        } catch (error) {
          session?.close();
          lastError = error;
        }
      }
      if (sessions.length) return sessions;
      lastError = new Error("No page matched the Doubao shell signals");
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 350));
  }
  throw new Error(`No verified Doubao renderer on 127.0.0.1:${port}: ${lastError?.message ?? "timed out"}`);
}

function validateTheme(theme, file) {
  if (theme.schemaVersion !== 1 || typeof theme.id !== "string" || !theme.id.trim()) {
    throw new Error(`${file} has an unsupported schema or id`);
  }
  const colorKeys = ["accent", "accentDeep", "cream", "creamSoft", "ink", "muted"];
  for (const key of colorKeys) {
    if (!/^#[0-9a-f]{6}$/i.test(theme[key] || "")) throw new Error(`Invalid theme color: ${key}`);
  }
  if (theme.pet !== undefined) {
    if (!theme.pet || typeof theme.pet !== "object" || Array.isArray(theme.pet)) throw new Error("Theme pet must be an object");
    if (typeof theme.pet.enabled !== "boolean") throw new Error("Theme pet.enabled must be a boolean");
    if (theme.pet.enabled && (typeof theme.pet.spritesheet !== "string" || !theme.pet.spritesheet.trim())) {
      throw new Error("Enabled theme pet must provide a spritesheet");
    }
  }
  return theme;
}

async function readImageDataUrl(assetsDir, relativePath, label) {
  if (typeof relativePath !== "string" || !relativePath.trim()) return "";
  const rootPath = path.resolve(assetsDir);
  const imagePath = path.resolve(rootPath, relativePath);
  if (imagePath !== rootPath && !imagePath.startsWith(`${rootPath}${path.sep}`)) {
    throw new Error(`${label} must stay inside the assets directory`);
  }
  const image = await fs.readFile(imagePath);
  if (image.length < 1 || image.length > 16 * 1024 * 1024) throw new Error(`${label} must be between 1 byte and 16 MB`);
  const extension = path.extname(imagePath).toLowerCase();
  const mime = extension === ".svg" ? "image/svg+xml" : extension === ".jpg" || extension === ".jpeg" ? "image/jpeg" : extension === ".webp" ? "image/webp" : extension === ".png" ? "image/png" : null;
  if (!mime) throw new Error(`Unsupported ${label.toLowerCase()} format: ${extension || "missing"}`);
  return `data:${mime};base64,${image.toString("base64")}`;
}

async function loadPayload(assetsDir = null) {
  const selectedAssets = assetsDir || path.join(root, "assets");
  const cssPath = path.join(selectedAssets, "dream-skin.css");
  const selectedScriptPath = path.join(selectedAssets, "renderer-inject.js");
  const scriptPath = await fs.access(selectedScriptPath).then(() => selectedScriptPath).catch(() => path.join(root, "assets", "renderer-inject.js"));
  const themePath = path.join(selectedAssets, "theme.json");
  const [css, template, themeText] = await Promise.all([
    fs.readFile(cssPath, "utf8"),
    fs.readFile(scriptPath, "utf8"),
    fs.readFile(themePath, "utf8"),
  ]);
  const theme = validateTheme(JSON.parse(themeText), themePath);
  const artDataUrl = await readImageDataUrl(selectedAssets, theme.image, "Theme image");
  const petDataUrl = theme.pet?.enabled
    ? await readImageDataUrl(selectedAssets, theme.pet.spritesheet, "Pet spritesheet")
    : "";
  const payload = template
    .replace("__DOUBAO_DREAM_SKIN_VERSION_JSON__", JSON.stringify(VERSION))
    .replace("__DOUBAO_DREAM_SKIN_CSS_JSON__", JSON.stringify(css))
    .replace("__DOUBAO_DREAM_SKIN_THEME_JSON__", JSON.stringify(theme))
    .replace("__DOUBAO_DREAM_SKIN_ART_JSON__", JSON.stringify(artDataUrl))
    .replace("__DOUBAO_DREAM_SKIN_PET_JSON__", JSON.stringify(petDataUrl));
  return { payload, theme, bytes: Buffer.byteLength(payload) };
}

async function remove(session) {
  const removed = await session.evaluate(`(() => {
    window.__DOUBAO_DREAM_SKIN_DISABLED__ = true;
    const state = window.__DOUBAO_DREAM_SKIN_STATE__;
    if (state?.cleanup) return state.cleanup();
    document.getElementById("doubao-dream-skin-style")?.remove();
    document.documentElement.classList.remove("doubao-dream-skin");
    delete window.__DOUBAO_DREAM_SKIN_STATE__;
    return true;
  })()`);
  await session.send("Page.setBypassCSP", { enabled: false }).catch(() => {});
  return removed;
}

async function verify(session) {
  return session.evaluate(`(() => {
    const role = (name) => document.querySelector('[data-dbs-role="' + name + '"]');
    const box = (node) => {
      if (!node) return null;
      const rect = node.getBoundingClientRect();
      const css = getComputedStyle(node);
      return { width: Math.round(rect.width), height: Math.round(rect.height), visible: rect.width > 0 && rect.height > 0 && css.display !== "none" && css.visibility !== "hidden" };
    };
    const result = {
      installed: document.documentElement.classList.contains("doubao-dream-skin"),
      version: window.__DOUBAO_DREAM_SKIN_STATE__?.version || null,
      stylePresent: Boolean(document.getElementById("doubao-dream-skin-style")),
      sidebar: box(role("sidebar")),
      composer: box(role("composer")),
      home: box(role("home")),
      headline: box(role("headline")),
      suggestions: [...document.querySelectorAll('[data-dbs-role="suggestion"]')].map((node) => ({
        ...box(node),
        hidden: node.dataset.dbsHidden,
        index: node.dataset.dbsCardIndex,
        x: Math.round(node.getBoundingClientRect().x),
        y: Math.round(node.getBoundingClientRect().y),
        z: getComputedStyle(node).zIndex,
      })),
      rose: (() => {
        const node = document.getElementById('doubao-rose-showcase');
        return node ? { box: box(node), background: getComputedStyle(node).backgroundImage.slice(0, 80) } : null;
      })(),
      pet: (() => {
        const node = document.getElementById('doubao-dream-pet');
        const toggle = document.getElementById('doubao-dream-pet-toggle');
        return node ? {
          box: box(node),
          state: node.dataset.dbsPetState || null,
          hidden: node.hidden,
          toggleActive: toggle?.dataset.dbsPetActive || null,
        } : null;
      })(),
      viewport: { width: innerWidth, height: innerHeight },
      horizontalOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    };
    result.pass = result.installed && result.version === ${JSON.stringify(VERSION)} && result.stylePresent &&
      Boolean(result.sidebar?.visible) && Boolean(result.composer?.visible) && !result.horizontalOverflow;
    return result;
  })()`);
}

async function capture(session, outputPath) {
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  const result = await session.send("Page.captureScreenshot", {
    format: "png",
    fromSurface: true,
    captureBeyondViewport: false,
  });
  await fs.writeFile(outputPath, Buffer.from(result.data, "base64"));
}

async function runOneShot(options) {
  const connected = await connectVerifiedTargets(options.port, options.timeoutMs);
  const loaded = options.mode === "once" ? await loadPayload(options.assetsDir) : null;
  const output = [];
  let captured = false;
  for (const { target, session, probe: probeResult } of connected) {
    try {
      if (options.mode === "remove") await remove(session);
      else if (options.mode === "once") await session.evaluate(loaded.payload);
      if (options.reload) {
        await session.send("Page.reload", { ignoreCache: true });
        await new Promise((resolve) => setTimeout(resolve, 1800));
      }
      const result = options.mode === "inspect"
        ? await session.evaluate(`(() => [...document.querySelectorAll("body *")].map((node) => {
            const rect = node.getBoundingClientRect();
            const text = (node.innerText || node.textContent || "").replace(/\\s+/g, " ").trim();
            if (rect.left < 250 || rect.top < 280 || rect.top > 650 || rect.width < 100 || rect.width > 500 || rect.height < 24 || rect.height > 90 || text.length < 4 || text.length > 60 || node.children.length > 5) return null;
            return { tag: node.tagName, className: String(node.className || "").slice(0, 180), role: node.getAttribute("role"), text, rect: { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) } };
          }).filter(Boolean).slice(0, 80))()`)
        : options.mode === "remove"
        ? await session.evaluate(`!document.documentElement.classList.contains("doubao-dream-skin") && !document.getElementById("doubao-dream-skin-style")`)
        : await verify(session);
      output.push({ targetId: target.id, title: target.title, url: target.url, probe: probeResult, result });
      if (options.screenshot && !captured) {
        await capture(session, options.screenshot);
        captured = true;
      }
    } finally {
      session.close();
    }
  }
  console.log(JSON.stringify({ mode: options.mode, version: VERSION, port: options.port, targets: output }, null, 2));
  const failed = output.length === 0 || output.some((item) => options.mode === "inspect" ? false : options.mode === "remove" ? item.result !== true : !item.result?.pass);
  if (failed) process.exitCode = 2;
}

async function runWatch(options) {
  const { payload } = await loadPayload(options.assetsDir);
  const sessions = new Map();
  let stopping = false;
  const stop = () => { stopping = true; };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  while (!stopping) {
    let targets = [];
    try {
      targets = await listTargets(options.port);
    } catch (error) {
      console.error(`[doubao-dream-skin] ${error.message}`);
      await new Promise((resolve) => setTimeout(resolve, 1000));
      continue;
    }
    const active = new Set(targets.map((target) => target.id));
    for (const [id, session] of sessions) {
      if (!active.has(id) || session.closed) {
        session.close();
        sessions.delete(id);
      }
    }
    for (const target of targets) {
      if (sessions.has(target.id)) continue;
      let session;
      try {
        session = await new CdpSession(target, options.port).open();
        const result = await probe(session);
        if (!result?.doubao) {
          session.close();
          continue;
        }
        session.on("Page.loadEventFired", () => {
          setTimeout(() => session.evaluate(payload).catch((error) => console.error(`[doubao-dream-skin] reinject failed: ${error.message}`)), 250);
        });
        await session.evaluate(payload);
        sessions.set(target.id, session);
        console.log(`[doubao-dream-skin] injected ${target.id} (${target.url})`);
      } catch (error) {
        session?.close();
        console.error(`[doubao-dream-skin] inject failed for ${target.id}: ${error.message}`);
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 900));
  }
  for (const session of sessions.values()) session.close();
}

try {
  const options = parseArgs(process.argv.slice(2));
  if (options.mode === "check") {
    const loaded = await loadPayload(options.assetsDir);
    console.log(JSON.stringify({ pass: true, version: VERSION, theme: loaded.theme.id, payloadBytes: loaded.bytes }, null, 2));
  } else if (options.mode === "watch") {
    await runWatch(options);
  } else {
    await runOneShot(options);
  }
} catch (error) {
  console.error(`[doubao-dream-skin] ${error.stack || error.message}`);
  process.exitCode = 1;
}
