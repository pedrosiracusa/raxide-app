import type { Participant } from "../shared/types";

export interface DraftParticipantItem {
  clientKey: string;
  id?: string;
  name: string;
  pixKey: string;
}

export interface ParticipantDraftDiff {
  toDelete: Participant[];
  toUpdate: Array<{ id: string; name: string; pixKey: string | null }>;
  toAdd: Array<{ name: string; pixKey: string | null }>;
}

function normalizeName(name: string): string {
  return name.trim().toLowerCase();
}

export function createClientKey(
  randomUuid: (() => string) | undefined = globalThis.crypto?.randomUUID?.bind(globalThis.crypto),
): string {
  if (typeof randomUuid === "function") {
    return `new-${randomUuid()}`;
  }
  return `new-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createDraftFromParticipants(participants: Participant[]): DraftParticipantItem[] {
  return participants.map((p) => ({
    clientKey: p.id,
    id: p.id,
    name: p.name,
    pixKey: p.pixKey ?? "",
  }));
}

export function validateNewDraftParticipant(
  draft: DraftParticipantItem[],
  rawName: string,
): { valid: true; name: string } | { valid: false; error: string } {
  const name = rawName.trim();
  if (!name) {
    return { valid: false, error: "Informe o nome do participante." };
  }
  const normalized = normalizeName(name);
  if (draft.some((p) => normalizeName(p.name) === normalized)) {
    return { valid: false, error: `Já existe um participante chamado "${name}" neste evento.` };
  }
  return { valid: true, name };
}

export function validateParticipantDraft(
  draft: DraftParticipantItem[],
): { valid: true } | { valid: false; error: string } {
  if (draft.length === 0) {
    return { valid: false, error: "O evento precisa ter pelo menos um participante." };
  }

  const seen = new Set<string>();
  for (const item of draft) {
    const trimmed = item.name.trim();
    if (!trimmed) {
      return { valid: false, error: "Nenhum participante pode ficar com nome vazio." };
    }
    const normalized = normalizeName(trimmed);
    if (seen.has(normalized)) {
      return { valid: false, error: `Não é permitido manter participantes com nomes iguais ("${trimmed}").` };
    }
    seen.add(normalized);
  }

  return { valid: true };
}

export function diffParticipantDraft(
  original: Participant[],
  draft: DraftParticipantItem[],
): ParticipantDraftDiff {
  const originalById = new Map(original.map((p) => [p.id, p]));
  const draftIds = new Set(draft.map((d) => d.id).filter((id): id is string => Boolean(id)));

  const toDelete = original.filter((p) => !draftIds.has(p.id));
  const toUpdate: ParticipantDraftDiff["toUpdate"] = [];
  const toAdd: ParticipantDraftDiff["toAdd"] = [];

  for (const item of draft) {
    const trimmedName = item.name.trim();
    const normalizedPix = item.pixKey.trim() || null;

    if (!item.id) {
      toAdd.push({ name: trimmedName, pixKey: normalizedPix });
      continue;
    }

    const orig = originalById.get(item.id);
    if (!orig) continue;

    if (trimmedName !== orig.name || normalizedPix !== orig.pixKey) {
      toUpdate.push({
        id: item.id,
        name: trimmedName,
        pixKey: normalizedPix,
      });
    }
  }

  return { toDelete, toUpdate, toAdd };
}
