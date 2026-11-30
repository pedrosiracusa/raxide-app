import { describe, expect, it } from "vitest";
import type { Participant } from "../shared/types";
import {
  createClientKey,
  createDraftFromParticipants,
  diffParticipantDraft,
  validateNewDraftParticipant,
  validateParticipantDraft,
} from "./participantDraft";

const original: Participant[] = [
  { id: "p1", eventId: "evt-1", name: "Pedro", pixKey: "pedro@pix" },
  { id: "p2", eventId: "evt-1", name: "Ana", pixKey: null },
  { id: "p3", eventId: "evt-1", name: "Caio", pixKey: "11999999999" },
];

describe("participantDraft", () => {
  it("cria o rascunho inicial a partir dos participantes do evento", () => {
    expect(createDraftFromParticipants(original)).toEqual([
      { clientKey: "p1", id: "p1", name: "Pedro", pixKey: "pedro@pix" },
      { clientKey: "p2", id: "p2", name: "Ana", pixKey: "" },
      { clientKey: "p3", id: "p3", name: "Caio", pixKey: "11999999999" },
    ]);
  });

  it("valida adição de novo participante bloqueando vazio e nomes duplicados", () => {
    const draft = createDraftFromParticipants(original);

    expect(validateNewDraftParticipant(draft, "   ")).toEqual({
      valid: false,
      error: "Informe o nome do participante.",
    });

    expect(validateNewDraftParticipant(draft, "  pedro ")).toEqual({
      valid: false,
      error: 'Já existe um participante chamado "pedro" neste evento.',
    });

    expect(validateNewDraftParticipant(draft, " Bia ")).toEqual({
      valid: true,
      name: "Bia",
    });
  });

  it("valida o rascunho completo contra lista vazia, nome vazio ou duplicado", () => {
    expect(validateParticipantDraft([])).toEqual({
      valid: false,
      error: "O evento precisa ter pelo menos um participante.",
    });

    expect(
      validateParticipantDraft([
        { clientKey: "p1", id: "p1", name: "Pedro", pixKey: "" },
        { clientKey: "new-1", name: "  ", pixKey: "" },
      ]),
    ).toEqual({
      valid: false,
      error: "Nenhum participante pode ficar com nome vazio.",
    });

    expect(
      validateParticipantDraft([
        { clientKey: "p1", id: "p1", name: "Pedro", pixKey: "" },
        { clientKey: "p2", id: "p2", name: "pedro", pixKey: "" },
      ]),
    ).toEqual({
      valid: false,
      error: 'Não é permitido manter participantes com nomes iguais ("pedro").',
    });

    expect(validateParticipantDraft(createDraftFromParticipants(original))).toEqual({
      valid: true,
    });
  });

  it("calcula corretamente adições, edições e remoções ao salvar o rascunho", () => {
    const draft = [
      // p1 inalterado
      { clientKey: "p1", id: "p1", name: "Pedro", pixKey: "pedro@pix" },
      // p2 atualizado (nome e pix)
      { clientKey: "p2", id: "p2", name: "Ana Clara", pixKey: "ana@pix" },
      // p3 removido (ausente do draft)
      // novo participante adicionado
      { clientKey: "new-1", name: "  Duda ", pixKey: "  " },
    ];

    expect(diffParticipantDraft(original, draft)).toEqual({
      toDelete: [{ id: "p3", eventId: "evt-1", name: "Caio", pixKey: "11999999999" }],
      toUpdate: [{ id: "p2", name: "Ana Clara", pixKey: "ana@pix" }],
      toAdd: [{ name: "Duda", pixKey: null }],
    });
  });

  it("gera clientKey mesmo em contextos HTTP inseguros sem crypto.randomUUID", () => {
    const key = createClientKey(undefined);
    expect(key.startsWith("new-")).toBe(true);
    expect(key.length).toBeGreaterThan(8);
  });
});
