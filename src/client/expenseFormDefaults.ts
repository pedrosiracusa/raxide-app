import type { Participant } from "../shared/types";

interface ResolveDefaultPaidByIdParams {
  prevPaidById: string;
  isAdmin: boolean;
  selectedParticipantId: string | null;
  participants: Participant[];
}

/**
 * Resolve o pagador padrão do formulário sem sobrescrever a escolha manual do admin.
 */
export function resolveDefaultPaidById({
  prevPaidById,
  isAdmin,
  selectedParticipantId,
  participants,
}: ResolveDefaultPaidByIdParams): string {
  if (!isAdmin) {
    return selectedParticipantId || "";
  }
  const prevStillValid = Boolean(prevPaidById) && participants.some((p) => p.id === prevPaidById);
  if (prevStillValid) {
    return prevPaidById;
  }
  return selectedParticipantId || participants[0]?.id || "";
}
