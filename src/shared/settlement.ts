import type {
  EventSummary,
  Expense,
  Participant,
  ParticipantBalance,
  SettlementPaymentRecord,
  Transfer,
} from "./types";

interface LedgerEntry {
  id: string;
  amount: number;
}

/**
 * Calcula saldos individuais e o menor conjunto de transferências em centavos inteiros.
 */
export function calculateEventSummary(
  participants: Participant[],
  expenses: Expense[],
  paidRecords: SettlementPaymentRecord[] = [],
): EventSummary {
  const participantMap = new Map<string, Participant>();
  const paidMap = new Map<string, number>();
  const owedMap = new Map<string, number>();

  for (const p of participants) {
    participantMap.set(p.id, p);
    paidMap.set(p.id, 0);
    owedMap.set(p.id, 0);
  }

  let totalSpentCents = 0;

  for (const expense of expenses) {
    if (expense.amountCents <= 0) {
      throw new Error(`Despesa ${expense.id} possui valor inválido: ${expense.amountCents}`);
    }
    if (!participantMap.has(expense.paidById)) {
      throw new Error(`Pagador ${expense.paidById} não pertence ao evento`);
    }

    const uniqueSplitIds = Array.from(new Set(expense.splitAmongIds)).filter((id) =>
      participantMap.has(id),
    );
    if (uniqueSplitIds.length === 0) {
      throw new Error(`Despesa ${expense.id} não possui participantes válidos no rateio`);
    }

    // Ordenação determinística garante que restos de divisão sejam sempre atribuídos igualmente
    uniqueSplitIds.sort((a, b) => a.localeCompare(b));

    totalSpentCents += expense.amountCents;
    paidMap.set(expense.paidById, (paidMap.get(expense.paidById) ?? 0) + expense.amountCents);

    const count = uniqueSplitIds.length;
    const baseShare = Math.floor(expense.amountCents / count);
    const remainder = expense.amountCents % count;

    for (let i = 0; i < count; i++) {
      const pid = uniqueSplitIds[i];
      const share = baseShare + (i < remainder ? 1 : 0);
      owedMap.set(pid, (owedMap.get(pid) ?? 0) + share);
    }
  }

  const balances: ParticipantBalance[] = participants.map((p) => {
    const totalPaidCents = paidMap.get(p.id) ?? 0;
    const totalOwedCents = owedMap.get(p.id) ?? 0;
    return {
      participantId: p.id,
      name: p.name,
      pixKey: p.pixKey,
      totalPaidCents,
      totalOwedCents,
      netCents: totalPaidCents - totalOwedCents,
    };
  });

  const paidLookup = new Map<string, string>();
  for (const record of paidRecords) {
    paidLookup.set(
      transferKey(record.fromId, record.toId, record.amountCents),
      record.paidAt,
    );
  }

  const rawTransfers = minimizeTransfers(balances);

  const transfers: Transfer[] = rawTransfers.map((t) => {
    const from = participantMap.get(t.fromId)!;
    const to = participantMap.get(t.toId)!;
    const paidAt = paidLookup.get(transferKey(t.fromId, t.toId, t.amountCents)) ?? null;
    return {
      fromId: t.fromId,
      fromName: from.name,
      toId: t.toId,
      toName: to.name,
      toPixKey: to.pixKey,
      amountCents: t.amountCents,
      isPaid: paidAt !== null,
      paidAt,
    };
  });

  return {
    totalSpentCents,
    balances,
    transfers,
  };
}

function transferKey(fromId: string, toId: string, amountCents: number): string {
  return `${fromId}::${toId}::${amountCents}`;
}

function pickLargest(entries: LedgerEntry[]): LedgerEntry | null {
  let bestIndex = -1;
  for (let i = 0; i < entries.length; i++) {
    const current = entries[i];
    if (current.amount <= 0) continue;
    if (bestIndex === -1) {
      bestIndex = i;
      continue;
    }
    const best = entries[bestIndex];
    if (
      current.amount > best.amount ||
      (current.amount === best.amount && current.id.localeCompare(best.id) < 0)
    ) {
      bestIndex = i;
    }
  }
  return bestIndex === -1 ? null : entries[bestIndex];
}

function minimizeTransfers(
  balances: ParticipantBalance[],
): Array<{ fromId: string; toId: string; amountCents: number }> {
  const debtors: LedgerEntry[] = [];
  const creditors: LedgerEntry[] = [];

  for (const b of balances) {
    if (b.netCents < 0) {
      debtors.push({ id: b.participantId, amount: -b.netCents });
    } else if (b.netCents > 0) {
      creditors.push({ id: b.participantId, amount: b.netCents });
    }
  }

  const result: Array<{ fromId: string; toId: string; amountCents: number }> = [];

  while (true) {
    const debtor = pickLargest(debtors);
    const creditor = pickLargest(creditors);
    if (!debtor || !creditor) break;

    const amountCents = Math.min(debtor.amount, creditor.amount);
    debtor.amount -= amountCents;
    creditor.amount -= amountCents;

    result.push({
      fromId: debtor.id,
      toId: creditor.id,
      amountCents,
    });
  }

  return result;
}
