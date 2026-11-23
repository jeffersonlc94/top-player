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

function neighboringCard(active: HTMLElement, direction: string) {
  const grid = active.parentElement;
  if (!active.matches(".card") || !grid?.matches(".catalog-screen .cards, .title-search .cards")) return;
  const columns = getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/).length;
  const index = Array.prototype.indexOf.call(grid.children, active);
  if (direction === "ArrowUp" && index < columns) {
    if (grid.closest(".title-search"))
      return grid.closest(".title-search")?.querySelector<HTMLElement>(".title-search-controls input");
    const catalog = grid.closest(".fixed-catalog-layout .catalog-screen");
    return catalog?.querySelector<HTMLElement>("#catalog-sort");
  }
  const column = index % columns;
  const offset = direction === "ArrowDown" ? columns :
    direction === "ArrowUp" ? -columns :
    direction === "ArrowRight" ? 1 :
    direction === "ArrowLeft" && column > 0 ? -1 : 0;
  if (!offset) return;
  const next = grid.children[index + offset];
  if (next instanceof HTMLButtonElement && !next.disabled) return next;
  if (direction !== "ArrowDown" && direction !== "ArrowRight") return;
  const last = grid.lastElementChild;
  if (index - column + columns < grid.children.length && last instanceof HTMLButtonElement)
    return last;
  const pagination = grid.nextElementSibling;
  if (!pagination?.matches(".pagination")) return active;
  const origin = active.getBoundingClientRect();
  const center = origin.left + origin.width / 2;
  let closest: HTMLElement = active;
  let distance = Infinity;
  for (const button of pagination.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")) {
    const rect = button.getBoundingClientRect();
    const nextDistance = Math.abs(rect.left + rect.width / 2 - center);
    if (nextDistance < distance) {
      closest = button;
      distance = nextDistance;
    }
  }
  return closest;
}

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
      if (el.closest(".tv-options")) return;
      const panel = el.closest<HTMLElement>(".fixed-settings-layout .settings-content");
      if (panel && !el.closest('dialog[open], [role="dialog"]')) {
        const controls = panel.querySelectorAll<HTMLElement>('button,input,select,textarea,[tabindex="0"]');
        if (el === controls[0]) {
          panel.scrollTop = 0;
          return;
        }
        const section = el.closest("section");
        const heading = section?.querySelector("h2");
        const bounds = panel.getBoundingClientRect();
        const rect = el.getBoundingClientRect();
        const top = Math.max(bounds.top, heading?.getBoundingClientRect().bottom || bounds.top) + 12;
        if (rect.top < top) panel.scrollTop -= top - rect.top;
        else if (rect.bottom > bounds.bottom - 12) panel.scrollTop += rect.bottom - bounds.bottom + 12;
        return;
      }
      el.scrollIntoView({ block: "nearest", inline: "nearest" });
      if (!el.matches(".catalog-screen .card") || el.closest(".fixed-catalog-layout")) return;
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
    if (e.key === "Escape" || e.key === "BrowserBack" || e.key === "GoBack" || e.keyCode === 10009) {
      e.preventDefault();
      if (!e.repeat) back();
      return;
    }
    if (e.defaultPrevented || e.isComposing || !e.key.startsWith("Arrow")) return;
    const active = document.activeElement as HTMLElement;
    const root = active?.closest('dialog[open], [role="dialog"], [role="listbox"]')
      || document.querySelector('dialog[open], [role="dialog"], [role="listbox"]') || document;
    if (e.key === "ArrowDown" && active?.matches(".catalog-screen .pagination button")) {
      e.preventDefault();
      return;
    }
    const verticalGroup = active?.closest(".device-management,.tv-network-pairing,.settings-content,.settings-tabs,.catalog-categories,.live-categories,.live-channels");
    const vertical = e.key === "ArrowUp" || e.key === "ArrowDown";
    if (
      ["INPUT", "TEXTAREA"].includes(active?.tagName) &&
      !guarded.has(active as HTMLInputElement | HTMLTextAreaElement) &&
      !["ArrowUp", "ArrowDown"].includes(e.key)
    )
      return;
    const card = active && root.contains(active) && neighboringCard(active, e.key);
    if (card) {
      e.preventDefault();
      card.focus({ preventScroll: true });
      return;
    }
    const items = [];
    const rects = [];
    const scope = vertical && verticalGroup && root.contains(verticalGroup) ? verticalGroup : root;
    for (const el of scope.querySelectorAll<HTMLElement>(
      'button,input,select,textarea,a[href],[tabindex="0"]',
    )) {
      if (el.hasAttribute("disabled") || el.closest('dialog:not([open])')) continue;
      const r = el.getBoundingClientRect();
      if (!r.width) continue;
      items.push(el);
      rects.push({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
    }
    e.preventDefault();
    const index = items.indexOf(active);
    if (index < 0 && root === document) {
      const settingsFocus = items.find((el) => el.matches('.settings-tabs [aria-pressed="true"]'))
        || items.find((el) => el.matches(".settings-tabs button"));
      if (settingsFocus) {
        settingsFocus.focus();
        return;
      }
      const liveFocus = items.find((el) => el.matches(
        '.live-workspace [data-restore-live-focus="true"], .live-workspace [data-guide-selected="true"], .live-categories button[aria-pressed="true"]',
      )) || items.find((el) => el.matches(".live-workspace .live-channel"));
      const destination = liveFocus || items.find((el) => el.matches('.app-sidebar [aria-current="page"]'));
      if (destination) {
        destination.focus();
        return;
      }
    }
    let next = items[nextFocus(rects, index, e.key)];
    if (vertical && next?.closest(".app-sidebar") && !active?.closest(".app-sidebar")) return;
    if (vertical && verticalGroup && index >= 0) {
      const candidates =
        e.key === "ArrowDown"
          ? rects.slice(index + 1)
          : rects.slice(0, index).reverse();
      const y = rects[index].y;
      const offset = candidates.findIndex(({ y: center }) =>
        e.key === "ArrowDown" ? center > y + 3 : center < y - 3,
      );
      next = offset < 0 ? active : items[index + (e.key === "ArrowDown" ? offset + 1 : -offset - 1)];
    }
    if (!next || next === active) return;
    if (onTv && next) guard(next);
    next.focus({ preventScroll: true });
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
