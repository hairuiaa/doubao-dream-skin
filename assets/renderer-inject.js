(() => {
  const VERSION = __DOUBAO_DREAM_SKIN_VERSION_JSON__;
  const CSS = __DOUBAO_DREAM_SKIN_CSS_JSON__;
  const THEME = __DOUBAO_DREAM_SKIN_THEME_JSON__;
  const ART = __DOUBAO_DREAM_SKIN_ART_JSON__;
  const PET = __DOUBAO_DREAM_SKIN_PET_JSON__;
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
  const dataUrlToObjectUrl = (dataUrl) => {
    if (!dataUrl) return null;
    const comma = dataUrl.indexOf(",");
    const mime = /^data:([^;,]+)/.exec(dataUrl)?.[1] || "image/png";
    const binary = atob(dataUrl.slice(comma + 1));
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return URL.createObjectURL(new Blob([bytes], { type: mime }));
  };
  const artObjectUrl = dataUrlToObjectUrl(ART);
  const petObjectUrl = dataUrlToObjectUrl(PET);
  if (artObjectUrl) root.style.setProperty("--dbs-art", `url("${artObjectUrl}")`);
  if (petObjectUrl) root.style.setProperty("--dbs-pet-sheet", `url("${petObjectUrl}")`);

  const marked = new Set();
  const roseOrigins = new Map();
  let roseResizeObserver = null;
  let petCleanup = () => {};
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

  const createPetRuntime = () => {
    if (!THEME.pet?.enabled || !petObjectUrl || !document.body) return () => {};
    const existingPet = document.getElementById("doubao-dream-pet");
    const existingToggle = document.getElementById("doubao-dream-pet-toggle");
    existingPet?.remove();
    existingToggle?.remove();

    const pet = document.createElement("div");
    pet.id = "doubao-dream-pet";
    pet.setAttribute("role", "button");
    pet.setAttribute("tabindex", "0");
    pet.setAttribute("aria-label", `${THEME.pet.displayName || "豆宝"}：单击挥手，双击跳跃，可拖动`);
    pet.innerHTML = '<span class="dbs-pet-sprite" aria-hidden="true"></span>';

    const toggle = document.createElement("button");
    toggle.id = "doubao-dream-pet-toggle";
    toggle.type = "button";
    toggle.textContent = "✿";
    toggle.setAttribute("aria-label", "显示或隐藏豆宝桌宠");
    toggle.title = "豆宝桌宠开关";

    document.body.append(pet, toggle);
    const sprite = pet.querySelector(".dbs-pet-sprite");
    const states = {
      idle: { row: 0, frames: 6, durations: [280, 110, 110, 140, 140, 320] },
      "running-right": { row: 1, frames: 8, durations: [120, 120, 120, 120, 120, 120, 120, 220] },
      "running-left": { row: 2, frames: 8, durations: [120, 120, 120, 120, 120, 120, 120, 220] },
      waving: { row: 3, frames: 4, durations: [140, 140, 140, 280] },
      jumping: { row: 4, frames: 5, durations: [140, 140, 140, 140, 280] },
      failed: { row: 5, frames: 8, durations: [140, 140, 140, 140, 140, 140, 140, 240] },
      waiting: { row: 6, frames: 6, durations: [150, 150, 150, 150, 150, 260] },
      running: { row: 7, frames: 6, durations: [120, 120, 120, 120, 120, 220] },
      review: { row: 8, frames: 6, durations: [150, 150, 150, 150, 150, 280] },
    };
    const enabledKey = "doubao-dream-skin:pet-enabled";
    const positionKey = "doubao-dream-skin:pet-position";
    const listeners = [];
    const listen = (target, name, handler, options) => {
      target.addEventListener(name, handler, options);
      listeners.push(() => target.removeEventListener(name, handler, options));
    };

    let animationTimer = null;
    let animationToken = 0;
    let currentState = "idle";
    let dragging = false;
    let moved = false;
    let dragStart = null;
    let petStart = null;

    const animate = (state, once = false, after = "idle") => {
      const definition = states[state] || states.idle;
      currentState = states[state] ? state : "idle";
      pet.dataset.dbsPetState = currentState;
      clearTimeout(animationTimer);
      const token = ++animationToken;
      let frame = 0;
      let cycles = 0;
      const tick = () => {
        if (token !== animationToken || pet.hidden) return;
        sprite.style.backgroundPosition = `${-frame * 192}px ${-definition.row * 208}px`;
        const delay = definition.durations[frame] || 140;
        frame += 1;
        if (frame >= definition.frames) {
          frame = 0;
          cycles += 1;
          if (once && cycles >= 1) {
            animate(after);
            return;
          }
        }
        animationTimer = setTimeout(tick, delay);
      };
      tick();
    };

    const setEnabled = (enabled) => {
      pet.hidden = !enabled;
      toggle.dataset.dbsPetActive = String(enabled);
      toggle.setAttribute("aria-pressed", String(enabled));
      localStorage.setItem(enabledKey, String(enabled));
      if (enabled) animate("idle");
      else {
        clearTimeout(animationTimer);
        animationToken += 1;
      }
    };

    try {
      const saved = JSON.parse(localStorage.getItem(positionKey) || "null");
      if (saved && Number.isFinite(saved.left) && Number.isFinite(saved.top)) {
        pet.style.left = `${Math.max(224, Math.min(innerWidth - 104, saved.left))}px`;
        pet.style.top = `${Math.max(82, Math.min(innerHeight - 112, saved.top))}px`;
        pet.style.right = "auto";
        pet.style.bottom = "auto";
      }
    } catch {}

    listen(toggle, "click", () => setEnabled(pet.hidden));
    listen(pet, "click", () => {
      if (!moved) animate("waving", true);
    });
    listen(pet, "dblclick", () => animate("jumping", true));
    listen(pet, "keydown", (event) => {
      if (event.key === "Enter") animate("waving", true);
      if (event.key === " ") {
        event.preventDefault();
        animate("jumping", true);
      }
    });
    listen(pet, "pointerdown", (event) => {
      dragging = true;
      moved = false;
      dragStart = { x: event.clientX, y: event.clientY };
      const rect = pet.getBoundingClientRect();
      petStart = { left: rect.left, top: rect.top };
      pet.setPointerCapture(event.pointerId);
      pet.dataset.dbsPetDragging = "true";
    });
    listen(pet, "pointermove", (event) => {
      if (!dragging) return;
      const dx = event.clientX - dragStart.x;
      const dy = event.clientY - dragStart.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) moved = true;
      pet.style.left = `${Math.max(224, Math.min(innerWidth - 104, petStart.left + dx))}px`;
      pet.style.top = `${Math.max(82, Math.min(innerHeight - 112, petStart.top + dy))}px`;
      pet.style.right = "auto";
      pet.style.bottom = "auto";
      if (Math.abs(dx) > 2 && currentState !== (dx > 0 ? "running-right" : "running-left")) {
        animate(dx > 0 ? "running-right" : "running-left");
      }
    });
    const finishDrag = () => {
      if (!dragging) return;
      dragging = false;
      delete pet.dataset.dbsPetDragging;
      const rect = pet.getBoundingClientRect();
      localStorage.setItem(positionKey, JSON.stringify({ left: Math.round(rect.left), top: Math.round(rect.top) }));
      animate("waiting", true);
      setTimeout(() => { moved = false; }, 0);
    };
    listen(pet, "pointerup", finishDrag);
    listen(pet, "pointercancel", finishDrag);
    listen(document, "focusin", (event) => {
      if (event.target instanceof Element && event.target.closest('[data-dbs-role="composer"], textarea, [contenteditable="true"]')) animate("review");
    });
    listen(document, "focusout", (event) => {
      if (event.target instanceof Element && event.target.closest('[data-dbs-role="composer"], textarea, [contenteditable="true"]')) animate("waiting", true);
    });
    listen(window, "resize", () => {
      const rect = pet.getBoundingClientRect();
      if (rect.right > innerWidth || rect.bottom > innerHeight) {
        pet.style.left = `${Math.max(224, Math.min(innerWidth - 104, rect.left))}px`;
        pet.style.top = `${Math.max(82, Math.min(innerHeight - 112, rect.top))}px`;
        pet.style.right = "auto";
        pet.style.bottom = "auto";
      }
    });

    setEnabled(localStorage.getItem(enabledKey) !== "false");
    return () => {
      clearTimeout(animationTimer);
      animationToken += 1;
      for (const removeListener of listeners) removeListener();
      pet.remove();
      toggle.remove();
    };
  };

  petCleanup = createPetRuntime();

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
    petCleanup();
    style.remove();
    root.classList.remove(ROOT_CLASS);
    for (const property of ["--dbs-accent", "--dbs-accent-deep", "--dbs-cream", "--dbs-cream-soft", "--dbs-ink", "--dbs-muted", "--dbs-art", "--dbs-pet-sheet"]) {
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
    if (petObjectUrl) URL.revokeObjectURL(petObjectUrl);
    delete window.__DOUBAO_DREAM_SKIN_STATE__;
    return true;
  };

  window.__DOUBAO_DREAM_SKIN_STATE__ = { version: VERSION, theme: THEME.id, cleanup, scan };
  return { installed: true, version: VERSION, theme: THEME.id };
})();
