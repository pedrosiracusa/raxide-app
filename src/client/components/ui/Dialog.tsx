import { useEffect, useId, type ReactNode } from "react";
import { X } from "lucide-react";

let openDialogCount = 0;
let previousBodyOverflow = "";
let previousHtmlOverflow = "";

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  icon?: ReactNode;
  maxWidth?: "md" | "lg";
  disableClose?: boolean;
  children: ReactNode;
}

/**
 * Componente compartilhado de modal dialog acessível (ESC para fechar, scroll interno).
 */
export function Dialog({
  open,
  onClose,
  title,
  icon,
  maxWidth = "md",
  disableClose = false,
  children,
}: DialogProps) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !disableClose) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose, disableClose]);

  useEffect(() => {
    if (!open) return;

    if (openDialogCount === 0) {
      previousBodyOverflow = document.body.style.overflow;
      previousHtmlOverflow = document.documentElement.style.overflow;
      document.body.style.overflow = "hidden";
      document.documentElement.style.overflow = "hidden";
    }
    openDialogCount += 1;

    return () => {
      openDialogCount = Math.max(0, openDialogCount - 1);
      if (openDialogCount === 0) {
        document.body.style.overflow = previousBodyOverflow;
        document.documentElement.style.overflow = previousHtmlOverflow;
      }
    };
  }, [open]);

  if (!open) return null;

  const widthClass = maxWidth === "lg" ? "max-w-lg" : "max-w-md";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? titleId : undefined}
    >
      <div
        className={`max-h-[90vh] w-full ${widthClass} overflow-y-auto overscroll-contain rounded-2xl bg-white p-5 shadow-xl`}
      >
        {title && (
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              {icon && <div className="shrink-0">{icon}</div>}
              <h2 id={titleId} className="text-base font-semibold text-slate-900">
                {title}
              </h2>
            </div>
            {!disableClose && (
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Fechar"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
