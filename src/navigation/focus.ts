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
export function installRemote(back: () => void) {
  let focusFrame = 0;
  const reveal = (e: FocusEvent) => {
    const el = e.target as HTMLElement;
    if (!el?.matches('button,input,select,textarea,[tabindex="0"]')) return;
    cancelAnimationFrame(focusFrame);
    focusFrame = requestAnimationFrame(
      () =>
        el.isConnected &&
        el.scrollIntoView({ block: "nearest", inline: "nearest" }),
    );
  };
  document.addEventListener("focusin", reveal);
  const activate = (e: KeyboardEvent) => {
    if (e.key !== "Enter") return;
    const el = e.target as HTMLElement;
    if (!el?.matches('button,input[type="checkbox"]')) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "keyup") {
      enterDown = false;
      return;
    }
    if (enterDown || e.repeat) return;
    enterDown = true;
    el.click();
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
    if (e.key === "Escape" || e.keyCode === 10009) {
      e.preventDefault();
      back();
      return;
    }
    const root = document.querySelector('[role="dialog"]') || document;
    const items = Array.from(
      root.querySelectorAll<HTMLElement>(
        'button,input,select,textarea,a[href],[tabindex="0"]',
      ),
    ).filter(
      (el) =>
        !el.hasAttribute("disabled") && el.getBoundingClientRect().width > 0,
    );
    if (!e.key.startsWith("Arrow")) return;
    const active = document.activeElement as HTMLElement;
    if (
      ["INPUT", "TEXTAREA"].includes(active?.tagName) &&
      !["ArrowUp", "ArrowDown"].includes(e.key)
    )
      return;
    const rects = items.map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    e.preventDefault();
    const next = items[nextFocus(rects, items.indexOf(active), e.key)];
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
    cancelAnimationFrame(focusFrame);
    document.removeEventListener("focusin", reveal);
    document.removeEventListener("keydown", handler);
    document.removeEventListener("keydown", activate, true);
    document.removeEventListener("keyup", release, true);
  };
}
