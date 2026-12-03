import type {
  EventSummary,
  Expense,
  Participant,
  ParticipantBalance,
  SettlementMode,
  SettlementPaymentRecord,
  Transfer,
} from "./types";

export interface SettlementOptions {
  mode?: SettlementMode;
  centralParticipantId?: string | null;
}

interface LedgerEntry {
  id: string;
  amount: number;
}

/**
 * Calcula saldos individuais e as transferências em centavos inteiros
 * (modo mínimo ou centralizado em um participante).
 */
export function calculateEventSummary(
  participants: Participant[],
  expenses: Expense[],
  paidRecords: SettlementPaymentRecord[] = [],
  options: SettlementOptions = {},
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
  const extraCentCount = new Map<string, number>();

  const orderedExpenses = [...expenses].sort(
    (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );

  for (const expense of orderedExpenses) {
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

    // Prioriza quem recebeu menos centavos de resto até agora, desempatando por id
    uniqueSplitIds.sort((a, b) => {
      const diff = (extraCentCount.get(a) ?? 0) - (extraCentCount.get(b) ?? 0);
      return diff !== 0 ? diff : a.localeCompare(b);
    });

    totalSpentCents += expense.amountCents;
    paidMap.set(expense.paidById, (paidMap.get(expense.paidById) ?? 0) + expense.amountCents);

    const count = uniqueSplitIds.length;
    const baseShare = Math.floor(expense.amountCents / count);
    const remainder = expense.amountCents % count;

    for (let i = 0; i < count; i++) {
      const pid = uniqueSplitIds[i];
      const extra = i < remainder ? 1 : 0;
      if (extra > 0) {
        extraCentCount.set(pid, (extraCentCount.get(pid) ?? 0) + 1);
      }
      owedMap.set(pid, (owedMap.get(pid) ?? 0) + baseShare + extra);
    }
  }

  const balances: ParticipantBalance[] = participants.map((p) => {
    const totalPaidCents = paidMap.get(p.id) ?? 0;
    const totalOwedCents = owedMap.get(p.id) ?? 0;
    return {
      participantId: p.id,
      name: p.name,
      pixKey: p.pixKey,
      pixKeyError: Boolean(p.pixKeyError),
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

  const useCentralized =
    options.mode === "centralized" &&
    Boolean(options.centralParticipantId) &&
    participantMap.has(options.centralParticipantId!);

  const rawTransfers = useCentralized
    ? centralizeTransfers(balances, options.centralParticipantId!)
    : minimizeTransfers(balances);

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
      toPixKeyError: Boolean(to.pixKeyError),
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

function centralizeTransfers(
  balances: ParticipantBalance[],
  centralParticipantId: string,
): Array<{ fromId: string; toId: string; amountCents: number }> {
  const incoming: Array<{ fromId: string; toId: string; amountCents: number }> = [];
  const outgoing: Array<{ fromId: string; toId: string; amountCents: number }> = [];

  for (const b of balances) {
    if (b.participantId === centralParticipantId) continue;
    if (b.netCents < 0) {
      incoming.push({
        fromId: b.participantId,
        toId: centralParticipantId,
        amountCents: -b.netCents,
      });
    } else if (b.netCents > 0) {
      outgoing.push({
        fromId: centralParticipantId,
        toId: b.participantId,
        amountCents: b.netCents,
      });
    }
  }

  incoming.sort(
    (a, b) => b.amountCents - a.amountCents || a.fromId.localeCompare(b.fromId),
  );
  outgoing.sort(
    (a, b) => b.amountCents - a.amountCents || a.toId.localeCompare(b.toId),
  );

  return [...incoming, ...outgoing];
}

/**
 * Recomenda o melhor participante para centralizar os pagamentos:
 * prioriza quem tem saldo diferente de zero e o maior saldo positivo a receber,
 * reduzindo o volume total movimentado e a quantidade de Pix de saída.
 */
export function recommendCentralParticipantId(
  balances: ParticipantBalance[],
): string | null {
  if (balances.length === 0) return null;

  const sorted = [...balances].sort((a, b) => {
    const aActive = a.netCents !== 0 ? 1 : 0;
    const bActive = b.netCents !== 0 ? 1 : 0;
    if (aActive !== bActive) return bActive - aActive;

    const aCreditor = a.netCents > 0 ? 1 : 0;
    const bCreditor = b.netCents > 0 ? 1 : 0;
    if (aCreditor !== bCreditor) return bCreditor - aCreditor;

    if (a.netCents !== b.netCents) return b.netCents - a.netCents;

    return a.participantId.localeCompare(b.participantId);
  });

  return sorted[0].participantId;
}
