"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { moveId } from "@life/domain";
import { cx } from "@/lib/cx";
import { Icon } from "./icon";

/** Scroll the page while a dragged item is held near the top or bottom edge (phones have no wheel). */
export function useEdgeScroll() {
  const y = useRef<number | null>(null);
  useEffect(() => {
    const timer = setInterval(() => {
      if (y.current === null) return;
      const edge = 72;
      if (y.current < edge) window.scrollBy(0, -14);
      else if (y.current > window.innerHeight - edge) window.scrollBy(0, 14);
    }, 16);
    return () => clearInterval(timer);
  }, []);
  return y;
}

/** Follow one pointer on the window until it lifts; returns a function that stops early. */
export function followPointer(onMove: (e: PointerEvent) => void, onEnd: (cancelled: boolean) => void) {
  document.body.classList.add("is-sorting");
  const move = (e: PointerEvent) => onMove(e);
  const up = () => stop(false);
  const cancel = () => stop(true);
  function stop(cancelled: boolean) {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", cancel);
    document.body.classList.remove("is-sorting");
    onEnd(cancelled);
  }
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", cancel);
}

/**
 * Drag and drop order for one list, with a mouse, a finger or the keyboard (arrow keys on the handle).
 * `ids` is the saved order; while you drag, and until the saved order comes back, the list shows yours.
 * `onReorder` saves it and says whether that worked (on failure the list goes back).
 */
export function useSortable(ids: readonly string[], onReorder: (ids: string[]) => Promise<boolean> | boolean, describe: (id: string) => string) {
  const [drag, setDrag] = useState<{ id: string; order: string[] } | null>(null);
  const [local, setLocal] = useState<{ base: string; order: string[] } | null>(null);
  const [said, setSaid] = useState("");
  const els = useRef(new Map<string, HTMLElement>());
  const handles = useRef(new Map<string, HTMLButtonElement>());
  const focusAfter = useRef<string | null>(null);
  const edge = useEdgeScroll();
  const base = ids.join();
  // A saved order from the server replaces the one shown while saving
  const order = drag?.order ?? (local && local.base === base ? local.order : [...ids]);

  useEffect(() => {
    const id = focusAfter.current;
    focusAfter.current = null;
    if (id) handles.current.get(id)?.focus();
  });

  async function commit(next: string[], moved: string) {
    if (next.join() === base) return setLocal(null);
    setLocal({ base, order: next });
    setSaid(`${describe(moved)}: moved to place ${next.indexOf(moved) + 1} of ${next.length}`);
    const ok = await onReorder(next);
    if (!ok) setLocal(null);
  }

  function onPointerDown(e: ReactPointerEvent, id: string) {
    if (e.button !== 0) return;
    e.preventDefault();
    let current = [...order];
    setDrag({ id, order: current });
    const place = (clientY: number) => {
      const others = current.filter((x) => x !== id);
      let to = others.length;
      for (let i = 0; i < others.length; i++) {
        const r = els.current.get(others[i]!)?.getBoundingClientRect();
        if (r && clientY < r.top + r.height / 2) {
          to = i;
          break;
        }
      }
      const next = moveId(current, id, to);
      if (next.join() !== current.join()) {
        current = next;
        setDrag({ id, order: next });
      }
    };
    followPointer(
      (ev) => {
        edge.current = ev.clientY;
        place(ev.clientY);
      },
      (cancelled) => {
        edge.current = null;
        setDrag(null);
        if (!cancelled) void commit(current, id);
      },
    );
  }

  function onKeyDown(e: KeyboardEvent, id: string) {
    const at = order.indexOf(id);
    const to = e.key === "ArrowUp" ? at - 1 : e.key === "ArrowDown" ? at + 1 : e.key === "Home" ? 0 : e.key === "End" ? order.length - 1 : null;
    if (to === null) return;
    e.preventDefault();
    if (to < 0 || to >= order.length || to === at) return;
    focusAfter.current = id;
    void commit(moveId(order, id, to), id);
  }

  return {
    order,
    dragging: drag?.id ?? null,
    /** Spread on each item's outer element */
    item: (id: string) => ({
      ref: (el: HTMLElement | null) => {
        if (el) els.current.set(id, el);
        else els.current.delete(id);
      },
      "data-dragging": drag?.id === id ? "" : undefined,
    }),
    /** Props for each item's SortHandle */
    handle: (id: string) => ({
      label: describe(id),
      onPointerDown: (e: ReactPointerEvent) => onPointerDown(e, id),
      onKeyDown: (e: KeyboardEvent) => onKeyDown(e, id),
      buttonRef: (el: HTMLButtonElement | null) => {
        if (el) handles.current.set(id, el);
        else handles.current.delete(id);
      },
    }),
    /** A screen reader hears where the item went */
    announcer: (
      <span className="visually-hidden" role="status" aria-live="polite">
        {said}
      </span>
    ),
  };
}

/** The grip you drag an item by. Arrow keys move it too. */
export function SortHandle({
  label,
  onPointerDown,
  onKeyDown,
  buttonRef,
  className,
}: {
  label: string;
  onPointerDown: (e: ReactPointerEvent) => void;
  onKeyDown: (e: KeyboardEvent) => void;
  buttonRef?: (el: HTMLButtonElement | null) => void;
  className?: string;
}) {
  return (
    <button
      ref={buttonRef}
      type="button"
      className={cx("sort-handle", className)}
      aria-label={`Move ${label}. Drag, or use the up and down arrow keys.`}
      title="Drag to reorder"
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      onClick={(e) => e.preventDefault()}
    >
      <Icon name="grip" size="xs" />
    </button>
  );
}
