import type { EventDetail } from "../shared/types";
import { formatCents } from "./format";

function compareNamesPtBr(a: string, b: string): number {
  return a.localeCompare(b, "pt-BR", { sensitivity: "base" });
}

/**
 * Formata o fechamento para WhatsApp com pagadores agrupados em blocos individuais
 * em ordem alfabética e chaves Pix consolidadas ao final.
 */
export function formatSettlementForWhatsApp(
  event: Pick<EventDetail, "title" | "summary">,
  eventUrl?: string,
  formatCurrency: (cents: number) => string = formatCents,
): string {
  const lines: string[] = [
    `*Fechamento — ${event.title}*`,
    `Total gasto: ${formatCurrency(event.summary.totalSpentCents)}`,
    "",
  ];

  const { transfers } = event.summary;

  if (transfers.length === 0) {
    lines.push("Nenhuma transferência pendente.");
  } else {
    lines.push("*Quem paga quem:*");

    const byPayer = new Map<
      string,
      {
        fromName: string;
        items: Array<{
          toName: string;
          toPixKey: string | null;
          hasPixError: boolean;
          amountCents: number;
          isPaid: boolean;
        }>;
      }
    >();

    for (const t of transfers) {
      const group = byPayer.get(t.fromId) ?? { fromName: t.fromName, items: [] };
      group.items.push({
        toName: t.toName,
        toPixKey: t.toPixKey,
        hasPixError: Boolean(t.toPixKeyError && !t.isPaid),
        amountCents: t.amountCents,
        isPaid: t.isPaid,
      });
      byPayer.set(t.fromId, group);
    }

    const sortedPayers = Array.from(byPayer.values()).sort((a, b) =>
      compareNamesPtBr(a.fromName, b.fromName),
    );

    for (const payer of sortedPayers) {
      lines.push("", `*${payer.fromName}*`);
      const sortedItems = [...payer.items].sort((a, b) => compareNamesPtBr(a.toName, b.toName));
      for (const item of sortedItems) {
        const pixSuffix = item.hasPixError
          ? " (⚠️ Pix incorreto — aguardar correção)"
          : item.toPixKey
            ? ` (${item.toPixKey})`
            : "";
        const paidSuffix = item.isPaid ? " ✅ Pago" : "";
        lines.push(
          `→ *${formatCurrency(item.amountCents)}* para ${item.toName}${pixSuffix}${paidSuffix}`,
        );
      }
    }
  }

  if (eventUrl) {
    lines.push("", eventUrl);
  }

  return lines.join("\n");
}
