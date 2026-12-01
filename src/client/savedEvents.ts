const SAVED_EVENTS_KEY = "raxide:savedEvents";
const EVENT_PARTICIPANT_PREFIX = "raxide:event:";
const EVENT_PARTICIPANT_SUFFIX = ":participantId";
const MAX_SAVED_EVENTS = 30;

export type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem" | "length" | "key">;

export function eventParticipantStorageKey(eventId: string): string {
  return `${EVENT_PARTICIPANT_PREFIX}${eventId}${EVENT_PARTICIPANT_SUFFIX}`;
}

function readSavedList(storage: StorageLike): string[] {
  try {
    const raw = storage.getItem(SAVED_EVENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is string => typeof id === "string" && id.trim().length > 0);
  } catch {
    return [];
  }
}

function writeSavedList(storage: StorageLike, ids: string[]): void {
  try {
    const unique = Array.from(new Set(ids)).slice(0, MAX_SAVED_EVENTS);
    if (unique.length === 0) {
      storage.removeItem(SAVED_EVENTS_KEY);
    } else {
      storage.setItem(SAVED_EVENTS_KEY, JSON.stringify(unique));
    }
  } catch {
    // Ignora falhas de quota/privacidade em localStorage
  }
}

/**
 * Registra um eventId acessado/identificado no topo da lista do navegador.
 */
export function recordSavedEventId(storage: StorageLike, eventId: string): void {
  const trimmed = eventId.trim();
  if (!trimmed) return;
  const current = readSavedList(storage).filter((id) => id !== trimmed);
  writeSavedList(storage, [trimmed, ...current]);
}

/**
 * Lê os IDs de eventos salvos (incluindo chaves antigas raxide:event:<id>:participantId).
 */
export function getSavedEventIds(storage: StorageLike): string[] {
  const fromList = readSavedList(storage);
  const discovered: string[] = [];

  try {
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (
        key &&
        key.startsWith(EVENT_PARTICIPANT_PREFIX) &&
        key.endsWith(EVENT_PARTICIPANT_SUFFIX)
      ) {
        const id = key.slice(EVENT_PARTICIPANT_PREFIX.length, -EVENT_PARTICIPANT_SUFFIX.length);
        if (id) discovered.push(id);
      }
    }
  } catch {
    // Ignora falhas de leitura de chaves
  }

  return Array.from(new Set([...fromList, ...discovered])).slice(0, MAX_SAVED_EVENTS);
}

/**
 * Remove do navegador IDs de eventos que não existem mais no servidor.
 */
export function pruneMissingSavedEvents(storage: StorageLike, existingIds: string[]): void {
  const existingSet = new Set(existingIds);
  const allSaved = getSavedEventIds(storage);
  const kept = allSaved.filter((id) => existingSet.has(id));

  if (kept.length !== allSaved.length) {
    writeSavedList(storage, kept);
    for (const id of allSaved) {
      if (!existingSet.has(id)) {
        try {
          storage.removeItem(eventParticipantStorageKey(id));
        } catch {
          // Ignora falha
        }
      }
    }
  }
}
