import { Check, Copy } from "lucide-react";
import type { EventDetail } from "../../shared/types";
import { formatSettlementForWhatsApp } from "../whatsappSettlement";

interface CopyWhatsAppButtonProps {
  event: Pick<EventDetail, "title" | "summary">;
  copied: boolean;
  onCopy: (text: string) => void;
}

/**
 * Botão dedicado para copiar o fechamento formatado para WhatsApp.
 */
export function CopyWhatsAppButton({ event, copied, onCopy }: CopyWhatsAppButtonProps) {
  if (event.summary.transfers.length === 0) return null;

  return (
    <button
      type="button"
      onClick={() => onCopy(formatSettlementForWhatsApp(event, window.location.href))}
      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
    >
      {copied ? (
        <>
          <Check className="h-3.5 w-3.5 text-emerald-600" />
          Copiado!
        </>
      ) : (
        <>
          <Copy className="h-3.5 w-3.5" />
          Copiar p/ WhatsApp
        </>
      )}
    </button>
  );
}
