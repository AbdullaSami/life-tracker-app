"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "./icon";

/** Side panel for editing (native <dialog>: focus trap, Esc to close, inert background). */
export function Drawer({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="drawer"
      aria-labelledby="drawer-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose(); // click on the backdrop
      }}
    >
      <div className="drawer__panel">
        <header className="drawer__head">
          <h2 className="t-section" id="drawer-title">
            {title}
          </h2>
          <button type="button" className="btn btn--ghost" aria-label="Close" onClick={onClose}>
            <Icon name="close" size="sm" />
          </button>
        </header>
        <div className="drawer__body">{children}</div>
        {footer && <footer className="drawer__foot">{footer}</footer>}
      </div>
    </dialog>
  );
}
