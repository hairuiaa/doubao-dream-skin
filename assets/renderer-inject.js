(() => {
  const VERSION = __DOUBAO_DREAM_SKIN_VERSION_JSON__;
  const CSS = __DOUBAO_DREAM_SKIN_CSS_JSON__;
  const THEME = __DOUBAO_DREAM_SKIN_THEME_JSON__;
  const ART = __DOUBAO_DREAM_SKIN_ART_JSON__;
  const STYLE_ID = "doubao-dream-skin-style";
  const ROOT_CLASS = "doubao-dream-skin";

  window.__DOUBAO_DREAM_SKIN_DISABLED__ = false;
  window.__DOUBAO_DREAM_SKIN_STATE__?.cleanup?.();

  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = CSS;
  (document.head || document.documentElement).appendChild(style);

  const root = document.documentElement;
  root.classList.add(ROOT_CLASS);
  root.style.setProperty("--dbs-accent", THEME.accent);
  root.style.setProperty("--dbs-accent-deep", THEME.accentDeep);
  root.style.setProperty("--dbs-cream", THEME.cream);
  root.style.setProperty("--dbs-cream-soft", THEME.creamSoft);
  root.style.setProperty("--dbs-ink", THEME.ink);
  root.style.setProperty("--dbs-muted", THEME.muted);
  let artObjectUrl = null;
  if (ART) {
    const comma = ART.indexOf(",");
    const mime = /^data:([^;,]+)/.exec(ART)?.[1] || "image/png";
    const binary = atob(ART.slice(comma + 1));
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    artObjectUrl = URL.createObjectURL(new Blob([bytes], { type: mime }));
    root.style.setProperty("--dbs-art", `url("${artObjectUrl}")`);
  }

  const marked = new Set();
  const roseOrigins = new Map();
  let roseResizeObserver = null;
  const mark = (node, role) => {
    if (!(node instanceof Element)) return;
    node.dataset.dbsRole = role;
    marked.add(node);
  };
  const cleanText = (node) => (node?.innerText || node?.textContent || "").replace(/\s+/g, " ").trim();
  const visible = (node) => {
    if (!(node instanceof Element)) return false;
    const rect = node.getBoundingClientRect();
    const css = getComputedStyle(node);
    return rect.width > 0 && rect.height > 0 && css.display !== "none" && css.visibility !== "hidden";
  };
  const closestBox = (node, test, maxDepth = 10) => {
    let current = node;
    for (let depth = 0; current && depth < maxDepth; depth += 1, current = current.parentElement) {
      const rect = current.getBoundingClientRect();
      if (test(current, rect)) return current;
    }
    return null;
  };

  const findByExactText = (text) => [...document.querySelectorAll("body *")]
    .filter((node) => node.children.length <= 2 && cleanText(node) === text && visible(node));

  const ensureRoseShowcase = (home) => {
    if (THEME.layout !== "rose-showcase" || !(home instanceof Element)) return;
    let showcase = document.getElementById("doubao-rose-showcase");
    if (!showcase) {
      showcase = document.createElement("div");
      showcase.id = "doubao-rose-showcase";
      showcase.setAttribute("aria-hidden", "true");
      showcase.innerHTML = `
        <div class="dbs-rose-brand">
          <span class="dbs-rose-mark">✿</span>
          <span><b>${THEME.heroBrand || "玫瑰专属定制皮肤"}</b><small>${THEME.heroEdition || "Doubao Desktop 限定版"}</small></span>
        </div>
        <div class="dbs-rose-copy">
          <em>${THEME.heroScript || "Rose Edition"}</em>
          <strong>${THEME.heroTitle || "今天想创造什么？"}</strong>
          <span>${THEME.heroSubtitle || "让灵感在这里慢慢盛开"}</span>
        </div>
        <div class="dbs-rose-polaroid"><i></i><span>${THEME.polaroidCaption || "一页心情 · 一次相遇"}</span></div>
      `;
      if (artObjectUrl) {
        showcase.style.setProperty("background-image", `linear-gradient(90deg, rgba(255, 248, 246, .16), rgba(255, 248, 246, 0) 48%), url("${artObjectUrl}")`, "important");
        const polaroidImage = showcase.querySelector(".dbs-rose-polaroid i");
        if (polaroidImage) polaroidImage.style.setProperty("background-image", `url("${artObjectUrl}")`, "important");
      }
      home.prepend(showcase);
      marked.add(showcase);
    }
    let dock = document.getElementById("doubao-rose-card-dock");
    if (!dock) {
      dock = document.createElement("div");
      dock.id = "doubao-rose-card-dock";
      home.appendChild(dock);
      marked.add(dock);
    }
    const positionDock = () => {
      const gap = innerHeight <= 760 ? 10 : 14;
      dock.style.top = `${Math.ceil(showcase.offsetTop + showcase.offsetHeight + gap)}px`;
    };
    positionDock();
    if (!roseResizeObserver && typeof ResizeObserver === "function") {
      roseResizeObserver = new ResizeObserver(positionDock);
      roseResizeObserver.observe(home);
      roseResizeObserver.observe(showcase);
    }
  };

  const scan = () => {
    if (window.__DOUBAO_DREAM_SKIN_DISABLED__) return;
    mark(document.body?.firstElementChild, "shell");

    const newChat = findByExactText("新对话");
    const sidebarSignal = newChat.find((node) => node.getBoundingClientRect().left < 280);
    if (sidebarSignal) {
      const sidebar = closestBox(sidebarSignal, (node, rect) => {
        const text = cleanText(node);
        return rect.left < 20 && rect.width >= 150 && rect.width <= 360 && rect.height > innerHeight * 0.65 &&
          text.includes("新办公任务") && text.includes("AI 浏览器");
      }, 14);
      if (sidebar) {
        mark(sidebar, "sidebar");
        const candidates = sidebar.querySelectorAll("a, button, [role='button']");
        for (const item of candidates) {
          if (!visible(item)) continue;
          const rect = item.getBoundingClientRect();
          if (rect.height < 24 || rect.height > 64 || rect.width < 80) continue;
          mark(item, "nav-item");
          const selected = item.getAttribute("aria-current") === "page" ||
            item.getAttribute("aria-selected") === "true" ||
            /active|selected|current/i.test(item.className || "");
          item.dataset.dbsActive = String(selected);
        }
      }
    }

    const headline = findByExactText("有什么我能帮你的吗？")[0];
    if (headline) {
      mark(headline, "headline");
      const home = closestBox(headline, (_node, rect) => rect.width > 520 && rect.height > 320, 10);
      if (home) {
        mark(home, "home");
        ensureRoseShowcase(home);
      }
    }

    const editor = [...document.querySelectorAll("textarea, [contenteditable='true']")]
      .find((node) => visible(node) && /发消息|输入|message/i.test(node.getAttribute("placeholder") || node.getAttribute("data-placeholder") || node.getAttribute("aria-label") || cleanText(node)));
    if (editor) {
      const composer = closestBox(editor, (_node, rect) => rect.width > Math.min(480, innerWidth * 0.45) && rect.height >= 72 && rect.height <= 230, 9);
      if (composer) mark(composer, "composer");
    }

    const topTitle = newChat.find((node) => node.getBoundingClientRect().left > 300 && node.getBoundingClientRect().top < 90);
    if (topTitle) {
      const header = closestBox(topTitle, (_node, rect) => rect.left > 160 && rect.top < 20 && rect.width > innerWidth * 0.55 && rect.height >= 42 && rect.height <= 100, 8);
      if (header) mark(header, "header");
    }

    if (headline) {
      const centerX = innerWidth * 0.62;
      let suggestionIndex = 0;
      const suggestionNodes = [];
      for (const item of document.querySelectorAll("button, [role='button'], div[class*='cursor-pointer'][class*='rounded-']")) {
        if (!visible(item)) continue;
        const rect = item.getBoundingClientRect();
        const text = cleanText(item);
        if (rect.top > headline.getBoundingClientRect().bottom && rect.top < innerHeight * 0.68 &&
            rect.left > 250 && Math.abs(rect.left + rect.width / 2 - centerX) < innerWidth * 0.42 &&
            rect.width >= 130 && rect.width <= 440 && rect.height >= 32 && rect.height <= 76 && text.length >= 4 && text.length <= 48) {
          mark(item, "suggestion");
          item.dataset.dbsCardIndex = String(suggestionIndex);
          item.dataset.dbsHidden = String(THEME.layout === "rose-showcase" && suggestionIndex >= 4);
          suggestionNodes.push(item);
          suggestionIndex += 1;
        }
      }
      if (THEME.layout === "rose-showcase" && suggestionNodes.length) {
        const dock = document.getElementById("doubao-rose-card-dock");
        if (dock) {
          for (const node of suggestionNodes.slice(0, 4)) {
            if (node.parentElement === dock) continue;
            if (!roseOrigins.has(node)) roseOrigins.set(node, { parent: node.parentElement, next: node.nextSibling });
            dock.appendChild(node);
          }
        }
      }
    }

    for (const node of document.querySelectorAll("[data-message-author-role='user'], [data-testid*='user-message']")) {
      if (visible(node)) mark(node, "message-user");
    }
  };

  let scheduled = false;
  const scheduleScan = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      scan();
    });
  };
  const observer = new MutationObserver(scheduleScan);
  observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "aria-selected", "aria-current"] });
  scan();

  const cleanup = () => {
    observer.disconnect();
    roseResizeObserver?.disconnect();
    style.remove();
    root.classList.remove(ROOT_CLASS);
    for (const property of ["--dbs-accent", "--dbs-accent-deep", "--dbs-cream", "--dbs-cream-soft", "--dbs-ink", "--dbs-muted", "--dbs-art"]) {
      root.style.removeProperty(property);
    }
    for (const node of marked) {
      if (!node.isConnected) continue;
      delete node.dataset.dbsRole;
      delete node.dataset.dbsActive;
      delete node.dataset.dbsCardIndex;
      delete node.dataset.dbsHidden;
    }
    for (const [node, origin] of roseOrigins) {
      if (!node.isConnected || !origin.parent?.isConnected) continue;
      if (origin.next?.parentElement === origin.parent) origin.parent.insertBefore(node, origin.next);
      else origin.parent.appendChild(node);
    }
    document.getElementById("doubao-rose-card-dock")?.remove();
    document.getElementById("doubao-rose-showcase")?.remove();
    if (artObjectUrl) URL.revokeObjectURL(artObjectUrl);
    delete window.__DOUBAO_DREAM_SKIN_STATE__;
    return true;
  };

  window.__DOUBAO_DREAM_SKIN_STATE__ = { version: VERSION, theme: THEME.id, cleanup, scan };
  return { installed: true, version: VERSION, theme: THEME.id };
})();
