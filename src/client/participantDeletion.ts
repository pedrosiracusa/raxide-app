import type { Expense } from "../shared/types";

export type ParticipantDeletionKind = "has_expenses" | "split_only" | "none";

export interface ParticipantDeletionInfo {
  kind: ParticipantDeletionKind;
  paidCount: number;
  splitOnlyCount: number;
}

/**
 * Classifica o impacto da remoção de um participante com base nas despesas do evento.
 */
export function getParticipantDeletionInfo(
  expenses: Expense[],
  participantId: string,
): ParticipantDeletionInfo {
  let paidCount = 0;
  let splitOnlyCount = 0;

  for (const expense of expenses) {
    if (expense.paidById === participantId) {
      paidCount += 1;
    } else if (expense.splitAmongIds.includes(participantId)) {
      splitOnlyCount += 1;
    }
  }

  const kind: ParticipantDeletionKind =
    paidCount > 0 ? "has_expenses" : splitOnlyCount > 0 ? "split_only" : "none";

  return { kind, paidCount, splitOnlyCount };
}
