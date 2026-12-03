import type { EventDetail } from "../shared/types";
import { formatCents } from "./format";

function compareNamesPtBr(a: string, b: string): number {
  return a.localeCompare(b, "pt-BR", { sensitivity: "base" });
}

function joinListPtBr(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  const head = items.slice(0, -1).join(", ");
  return `${head} e ${items[items.length - 1]}`;
}

/**
 * Formata o fechamento para WhatsApp com pagadores agrupados em ordem alfabética
 * e chaves Pix consolidadas ao final.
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
      { fromName: string; items: Array<{ toName: string; amountCents: number; isPaid: boolean }> }
    >();
    const pixByReceiver = new Map<string, { name: string; pixKey: string; hasError: boolean }>();

    for (const t of transfers) {
      const group = byPayer.get(t.fromId) ?? { fromName: t.fromName, items: [] };
      group.items.push({ toName: t.toName, amountCents: t.amountCents, isPaid: t.isPaid });
      byPayer.set(t.fromId, group);

      if (t.toPixKey && !pixByReceiver.has(t.toId)) {
        pixByReceiver.set(t.toId, {
          name: t.toName,
          pixKey: t.toPixKey,
          hasError: Boolean(t.toPixKeyError && !t.isPaid),
        });
      }
    }

    const sortedPayers = Array.from(byPayer.values()).sort((a, b) =>
      compareNamesPtBr(a.fromName, b.fromName),
    );

    for (const payer of sortedPayers) {
      const sortedItems = [...payer.items].sort((a, b) => compareNamesPtBr(a.toName, b.toName));
      const formattedParts = sortedItems.map((item) => {
        const paidSuffix = item.isPaid ? " ✅ Pago" : "";
        return `*${formatCurrency(item.amountCents)}* para ${item.toName}${paidSuffix}`;
      });
      lines.push(`• ${payer.fromName}: ${joinListPtBr(formattedParts)}`);
    }

    if (pixByReceiver.size > 0) {
      lines.push("", "*Chaves Pix:*");
      const sortedPix = Array.from(pixByReceiver.values()).sort((a, b) =>
        compareNamesPtBr(a.name, b.name),
      );
      for (const entry of sortedPix) {
        if (entry.hasError) {
          lines.push(`• ${entry.name}: ⚠️ Pix incorreto — aguardar correção antes de pagar`);
        } else {
          lines.push(`• ${entry.name}: ${entry.pixKey}`);
        }
      }
    }
  }

  if (eventUrl) {
    lines.push("", eventUrl);
  }

  return lines.join("\n");
}
