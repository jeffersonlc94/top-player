export function nextFocus(
  elements: { x: number; y: number }[],
  current: number,
  direction: string,
) {
  const origin = elements[current];
  if (!origin) return 0;
  let best = current,
    score = Infinity;
  elements.forEach((p, i) => {
    const dx = p.x - origin.x,
      dy = p.y - origin.y;
    const forward =
      direction === "ArrowRight"
        ? dx
        : direction === "ArrowLeft"
          ? -dx
          : direction === "ArrowDown"
            ? dy
            : -dy;
    const cross =
      direction === "ArrowRight" || direction === "ArrowLeft"
        ? Math.abs(dy)
        : Math.abs(dx);
    const distance = forward + cross * 3;
    if (forward > 3 && distance < score) {
      score = distance;
      best = i;
    }
  });
  return best;
}
let enterDown = false;
const textFields = 'textarea,input:not([type]),input[type="text"],input[type="search"],input[type="url"],input[type="email"],input[type="password"],input[type="number"],input[type="tel"]';

export function installRemote(back: () => void) {
  const onTv = Boolean((window as Window & { tizen?: unknown }).tizen);
  const guarded = new Set<HTMLInputElement | HTMLTextAreaElement>();
  let editing: HTMLInputElement | HTMLTextAreaElement | undefined;
  let releaseEdit: (() => void) | undefined;
  const guard = (root: ParentNode) => {
    const fields = Array.from(root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(textFields));
    if (root instanceof HTMLElement && root.matches(textFields))
      fields.unshift(root as HTMLInputElement | HTMLTextAreaElement);
    for (const field of fields) {
      if (field === editing || field.readOnly || field.hasAttribute("data-edit-on-focus")) continue;
      field.readOnly = true;
      guarded.add(field);
    }
  };
  const observer = onTv ? new MutationObserver((records) => {
    for (const record of records)
      for (const node of record.addedNodes)
        if (node instanceof HTMLElement) guard(node);
    for (const field of guarded)
      if (!field.isConnected) {
        field.readOnly = false;
        guarded.delete(field);
      }
  }) : undefined;
  if (observer) {
    guard(document);
    observer.observe(document.body, { childList: true, subtree: true });
  }
  let focusFrame = 0;
  const reveal = (e: FocusEvent) => {
    const el = e.target as HTMLElement;
    if (!el?.matches('button,input,select,textarea,[tabindex="0"]')) return;
    cancelAnimationFrame(focusFrame);
    focusFrame = requestAnimationFrame(() => {
      if (!el.isConnected) return;
      el.scrollIntoView({ block: "nearest", inline: "nearest" });
      if (!el.matches(".catalog-screen .card")) return;
      const header = el.closest(".catalog-screen")?.querySelector(".catalog-header");
      if (!header) return;
      const overlap = header.getBoundingClientRect().bottom + 12 -
        el.getBoundingClientRect().top;
      if (overlap > 0) window.scrollBy(0, -overlap);
    });
  };
  document.addEventListener("focusin", reveal);
  const activate = (e: KeyboardEvent) => {
    if (e.key !== "Enter") return;
    const el = e.target as HTMLElement;
    const field = el as HTMLInputElement | HTMLTextAreaElement;
    if (!el?.matches('button,input[type="checkbox"]') && !guarded.has(field)) return;
    if (editing === field) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "keyup") {
      enterDown = false;
      return;
    }
    if (enterDown || e.repeat) return;
    enterDown = true;
    if (guarded.has(field)) {
      editing = field;
      field.blur();
      field.readOnly = false;
      const lock = () => {
        field.removeEventListener("blur", lock);
        field.readOnly = true;
        editing = undefined;
        releaseEdit = undefined;
      };
      releaseEdit = lock;
      field.addEventListener("blur", lock);
      field.focus();
    } else el.click();
  };
  const release = (e: KeyboardEvent) => {
    if (e.key === "Enter") {
      activate(e);
      enterDown = false;
    }
  };
  document.addEventListener("keydown", activate, true);
  document.addEventListener("keyup", release, true);
  const handler = (e: KeyboardEvent) => {
    if (editing && e.target === editing) {
      if (e.isComposing) return;
      if (e.key === "Enter" || e.key === "Escape" || e.keyCode === 10009) {
        e.preventDefault();
        const field = editing;
        field.blur();
        field.focus();
      }
      return;
    }
    if (e.key === "Escape" || e.keyCode === 10009) {
      e.preventDefault();
      back();
      return;
    }
    const root = document.querySelector('dialog[open], [role="dialog"]') || document;
    const active = document.activeElement as HTMLElement;
    const settingsGroup = active?.closest(".settings-content,.settings-tabs");
    const vertical = e.key === "ArrowUp" || e.key === "ArrowDown";
    const items = Array.from(
      root.querySelectorAll<HTMLElement>(
        'button,input,select,textarea,a[href],[tabindex="0"]',
      ),
    )
      .filter(
        (el) =>
          !el.hasAttribute("disabled") && el.getBoundingClientRect().width > 0,
      )
      .filter(
        (el) => !vertical || !settingsGroup || settingsGroup.contains(el),
      );
    if (!e.key.startsWith("Arrow")) return;
    if (
      ["INPUT", "TEXTAREA"].includes(active?.tagName) &&
      !guarded.has(active as HTMLInputElement | HTMLTextAreaElement) &&
      !["ArrowUp", "ArrowDown"].includes(e.key)
    )
      return;
    const rects = items.map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    e.preventDefault();
    const index = items.indexOf(active);
    let next = items[nextFocus(rects, index, e.key)];
    if (vertical && settingsGroup && index >= 0) {
      const candidates =
        e.key === "ArrowDown"
          ? items.slice(index + 1)
          : items.slice(0, index).reverse();
      const y =
        active.getBoundingClientRect().top +
        active.getBoundingClientRect().height / 2;
      next =
        candidates.find((el) => {
          const r = el.getBoundingClientRect(),
            center = r.top + r.height / 2;
          return e.key === "ArrowDown" ? center > y + 3 : center < y - 3;
        }) || active;
    }
    if (onTv && next) guard(next);
    next?.focus();
    next?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };
  document.addEventListener("keydown", handler);
  try {
    const input = (window as any).tizen?.tvinputdevice;
    for (const key of [
      "MediaPlayPause",
      "MediaPlay",
      "MediaPause",
      "MediaFastForward",
      "MediaRewind",
      "ChannelUp",
      "ChannelDown",
    ])
      try {
        input?.registerKey(key);
      } catch {}
  } catch {}
  return () => {
    observer?.disconnect();
    releaseEdit?.();
    for (const field of guarded) field.readOnly = false;
    cancelAnimationFrame(focusFrame);
    document.removeEventListener("focusin", reveal);
    document.removeEventListener("keydown", handler);
    document.removeEventListener("keydown", activate, true);
    document.removeEventListener("keyup", release, true);
  };
}
