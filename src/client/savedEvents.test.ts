import { describe, expect, it } from "vitest";
import {
  eventParticipantStorageKey,
  getSavedEventIds,
  pruneMissingSavedEvents,
  recordSavedEventId,
  type StorageLike,
} from "./savedEvents";

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
    removeItem(key: string) {
      map.delete(key);
    },
  };
}

describe("savedEvents", () => {
  it("registra eventos acessados em ordem mais recente e sem duplicatas", () => {
    const storage = createMemoryStorage();
    recordSavedEventId(storage, "evt-1");
    recordSavedEventId(storage, "evt-2");
    recordSavedEventId(storage, "evt-1");

    expect(getSavedEventIds(storage)).toEqual(["evt-1", "evt-2"]);
  });

  it("descobre eventos já identificados anteriormente via chave raxide:event:<id>:participantId", () => {
    const storage = createMemoryStorage({
      [eventParticipantStorageKey("evt-old")]: "p1",
    });

    expect(getSavedEventIds(storage)).toEqual(["evt-old"]);
  });

  it("remove do storage eventos que não existem mais no servidor", () => {
    const storage = createMemoryStorage({
      [eventParticipantStorageKey("evt-1")]: "p1",
      [eventParticipantStorageKey("evt-deleted")]: "p2",
    });
    recordSavedEventId(storage, "evt-deleted");
    recordSavedEventId(storage, "evt-1");

    pruneMissingSavedEvents(storage, ["evt-1"]);

    expect(getSavedEventIds(storage)).toEqual(["evt-1"]);
    expect(storage.getItem(eventParticipantStorageKey("evt-deleted"))).toBeNull();
    expect(storage.getItem(eventParticipantStorageKey("evt-1"))).toBe("p1");
  });
});
