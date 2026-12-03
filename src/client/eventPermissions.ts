import type { EventStatus, Expense, Transfer } from "../shared/types";

/**
 * Define se os detalhes do evento (gastos, fechamento e resumo) podem ser exibidos.
 */
export function canViewEventDetails({
  isAdmin,
  hasIdentifiedParticipant,
}: {
  isAdmin: boolean;
  hasIdentifiedParticipant: boolean;
}): boolean {
  return isAdmin || hasIdentifiedParticipant;
}

/**
 * Define se o fechamento e o resumo por pessoa podem ser exibidos.
 */
export function canViewSettlement({
  isAdmin,
  status,
}: {
  isAdmin: boolean;
  status: EventStatus;
}): boolean {
  return isAdmin || status === "closed";
}

/**
 * Define se o usuário atual pode marcar ou desmarcar uma transferência como paga.
 */
export function canToggleTransferPaid({
  isAdmin,
  selectedParticipantId,
  transfer,
}: {
  isAdmin: boolean;
  selectedParticipantId: string | null;
  transfer: Pick<Transfer, "fromId" | "toId">;
}): boolean {
  if (isAdmin) return true;
  if (!selectedParticipantId) return false;
  return transfer.fromId === selectedParticipantId || transfer.toId === selectedParticipantId;
}

/**
 * Ordena as transferências colocando primeiro os pagamentos do usuário,
 * depois os recebimentos do usuário, e por fim as demais transferências.
 */
export function sortTransfersForUser<T extends Pick<Transfer, "fromId" | "toId">>(
  transfers: T[],
  selectedParticipantId: string | null,
): T[] {
  if (!selectedParticipantId) return transfers;
  const userPayments: T[] = [];
  const userReceipts: T[] = [];
  const otherTransfers: T[] = [];

  for (const transfer of transfers) {
    if (transfer.fromId === selectedParticipantId) {
      userPayments.push(transfer);
    } else if (transfer.toId === selectedParticipantId) {
      userReceipts.push(transfer);
    } else {
      otherTransfers.push(transfer);
    }
  }

  return [...userPayments, ...userReceipts, ...otherTransfers];
}

/**
 * Formata o destino dos pagamentos de um participante (único ou múltiplos recebedores).
 */
export function formatUserPaymentTargets(
  transfers: Array<Pick<Transfer, "fromId" | "toName" | "amountCents">>,
  participantId: string | null,
  formatCurrency: (cents: number) => string,
): string {
  if (!participantId) return "";
  const userPayments = transfers.filter((t) => t.fromId === participantId);
  if (userPayments.length === 0) return "";
  if (userPayments.length === 1) {
    return ` para ${userPayments[0].toName}`;
  }

  const parts = userPayments.map((t) => `${formatCurrency(t.amountCents)} para ${t.toName}`);
  const last = parts.pop()!;
  return ` (${parts.join(", ")} e ${last})`;
}

export type ExpenseTab = "mine" | "all";

/**
 * Filtra as despesas conforme a aba selecionada ("mine" exibe apenas despesas pagas pelo participante).
 */
export function filterExpensesForTab(
  expenses: Expense[],
  tab: ExpenseTab,
  selectedParticipantId: string | null,
): Expense[] {
  if (tab === "all" || !selectedParticipantId) return expenses;
  return expenses.filter((e) => e.paidById === selectedParticipantId);
}

export type SettlementTab = "paying" | "receiving" | "all";

/**
 * Filtra as transferências do fechamento conforme a aba selecionada.
 */
export function filterTransfersForTab<T extends Pick<Transfer, "fromId" | "toId">>(
  transfers: T[],
  tab: SettlementTab,
  selectedParticipantId: string | null,
): T[] {
  if (tab === "all" || !selectedParticipantId) return transfers;
  if (tab === "paying") {
    return transfers.filter((t) => t.fromId === selectedParticipantId);
  }
  return transfers.filter((t) => t.toId === selectedParticipantId);
}

/**
 * Define se o participante atual pode cadastrar sua própria chave Pix (apenas uma vez, quando vazia).
 */
export function canRegisterOwnPix({
  selectedParticipantId,
  participant,
}: {
  selectedParticipantId: string | null;
  participant: { id: string; pixKey: string | null } | null;
}): boolean {
  if (!selectedParticipantId || !participant) return false;
  if (participant.id !== selectedParticipantId) return false;
  return !participant.pixKey?.trim();
}

/**
 * Define se o participante atual pode sinalizar (ou desmarcar) que sua chave Pix está incorreta.
 */
export function canFlagOwnPixError({
  selectedParticipantId,
  participant,
}: {
  selectedParticipantId: string | null;
  participant: { id: string; pixKey: string | null } | null;
}): boolean {
  if (!selectedParticipantId || !participant) return false;
  if (participant.id !== selectedParticipantId) return false;
  return Boolean(participant.pixKey?.trim());
}
