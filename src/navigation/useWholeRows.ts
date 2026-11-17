import { useEffect, type RefObject } from "react";

/** Size scroll windows to complete rows, leaving room for the focus indicator. */
export function useWholeRows(
  root: RefObject<HTMLElement | null>,
  revision: string,
) {
  useEffect(() => {
    const lists = root.current?.querySelectorAll<HTMLElement>(
      ".category-scroll,.live-categories .live-scroll",
    );
    if (!lists?.length) return;
    const catalogViewport = root.current?.closest(
      ".fixed-catalog-layout > .catalog-screen",
    );
    let frame = 0;
    const measure = () => {
      for (const list of lists) {
        const parent = list.parentElement!;
        const buttons = [
          ...list.querySelectorAll<HTMLElement>(":scope > button"),
        ];
        if (!buttons.length) continue;
        const row = Math.ceil(
          Math.max(...buttons.map((b) => b.getBoundingClientRect().height)),
        );
        const gap = 8,
          padding = 16;
        let following = 0;
        for (
          let sibling = list.nextElementSibling;
          sibling;
          sibling = sibling.nextElementSibling
        )
          following += sibling.getBoundingClientRect().height + 16;
        const parentRect = parent.getBoundingClientRect();
        const maximum = parseFloat(getComputedStyle(parent).maxHeight);
        // A sticky aside has intrinsic height: measuring its newly shortened
        // bottom would repeatedly remove another row on each resize callback.
        const bottom = catalogViewport
          ? catalogViewport.getBoundingClientRect().bottom
          : Number.isFinite(maximum)
          ? Math.min(window.innerHeight - 16, parentRect.top + maximum)
          : parentRect.bottom;
        const available =
          bottom - list.getBoundingClientRect().top - following - 20;
        const count = Math.max(
          1,
          Math.floor((available - padding + gap) / (row + gap)),
        );
        const height =
          Math.min(buttons.length, count) * (row + gap) - gap + padding;
        list.style.setProperty("--list-row-height", row + "px");
        list.style.height = height + "px";
      }
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const observer = new ResizeObserver(schedule);
    lists.forEach((list) => observer.observe(list.parentElement!));
    if (catalogViewport) observer.observe(catalogViewport);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [root, revision]);
}
