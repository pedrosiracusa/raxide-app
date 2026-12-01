import { Check, Copy, Lock, LockOpen, Trash2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import type { AdminEventListItem } from "../../shared/types";
import { formatCents, formatDateShort } from "../format";

interface EventListProps {
  events: AdminEventListItem[];
  isAdmin?: boolean;
  copiedId?: string | null;
  onCopyLink?: (eventId: string) => void;
  onToggleStatus?: (event: AdminEventListItem) => void;
  onDelete?: (event: AdminEventListItem) => void;
  emptyMessage?: string;
}

/**
 * Listagem reutilizável de eventos (clique no card abre `/e/:eventId`).
 */
export function EventList({
  events,
  isAdmin = false,
  copiedId = null,
  onCopyLink,
  onToggleStatus,
  onDelete,
  emptyMessage = "Nenhum evento encontrado.",
}: EventListProps) {
  const navigate = useNavigate();

  if (events.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
        {emptyMessage}
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {events.map((ev) => (
        <div
          key={ev.id}
          role="link"
          tabIndex={0}
          onClick={() => navigate(`/e/${ev.id}`)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              navigate(`/e/${ev.id}`);
            }
          }}
          className="flex cursor-pointer flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs transition hover:border-emerald-300 hover:shadow-sm sm:flex-row sm:items-center"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="font-semibold text-slate-900">{ev.title}</h3>
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                  ev.status === "open"
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-slate-200 text-slate-700"
                }`}
              >
                {ev.status === "open" ? "Aberto" : "Encerrado"}
              </span>
            </div>
            {ev.description && (
              <p className="mt-1 whitespace-pre-line text-xs text-slate-600">{ev.description}</p>
            )}
            <p className="mt-1 text-xs text-slate-500">
              {formatDateShort(ev.createdAt)} · {ev.participantCount} pessoas · {ev.expenseCount}{" "}
              gastos · Total {formatCents(ev.totalSpentCents)}
            </p>
          </div>

          {(onCopyLink || (isAdmin && (onToggleStatus || onDelete))) && (
            <div
              className="flex flex-wrap items-center gap-2"
              onClick={(e) => e.stopPropagation()}
            >
              {onCopyLink && (
                <button
                  type="button"
                  onClick={() => onCopyLink(ev.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  {copiedId === ev.id ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Copiado!
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copiar link
                    </>
                  )}
                </button>
              )}

              {isAdmin && onToggleStatus && (
                <button
                  type="button"
                  onClick={() => onToggleStatus(ev)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  title={ev.status === "open" ? "Encerrar evento" : "Reabrir evento"}
                >
                  {ev.status === "open" ? (
                    <>
                      <Lock className="h-3.5 w-3.5" />
                      Encerrar
                    </>
                  ) : (
                    <>
                      <LockOpen className="h-3.5 w-3.5" />
                      Reabrir
                    </>
                  )}
                </button>
              )}

              {isAdmin && onDelete && (
                <button
                  type="button"
                  onClick={() => onDelete(ev)}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
                  title="Apagar evento"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
