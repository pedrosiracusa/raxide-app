import { describe, expect, it } from "vitest";
import type { EventDetail } from "../shared/types";
import { signSessionToken } from "./auth";
import type { Bindings } from "./env";
import app from "./index";

interface EventRow {
  id: string;
  title: string;
  description: string | null;
  status: "open" | "closed";
  settlement_mode: "minimized" | "centralized";
  central_participant_id: string | null;
  created_at: string;
}

interface ParticipantRow {
  id: string;
  event_id: string;
  name: string;
  pix_key: string | null;
  pix_key_error: number;
}

interface ExpenseRow {
  id: string;
  event_id: string;
  paid_by_id: string;
  description: string;
  amount_cents: number;
  created_at: string;
  split_all: number;
}

interface ExpenseParticipantRow {
  expense_id: string;
  participant_id: string;
}

/**
 * Mock em memória de D1Database cobrindo as queries de eventos, participantes e despesas.
 */
function createMockD1() {
  const events: EventRow[] = [
    {
      id: "evt-1",
      title: "Churrasco",
      description: null,
      status: "open",
      settlement_mode: "minimized",
      central_participant_id: null,
      created_at: "2026-11-30T12:00:00.000Z",
    },
  ];
  const participants: ParticipantRow[] = [
    { id: "p1", event_id: "evt-1", name: "Pedro", pix_key: null, pix_key_error: 0 },
    { id: "p2", event_id: "evt-1", name: "Ana", pix_key: null, pix_key_error: 0 },
  ];
  const expenses: ExpenseRow[] = [];
  const expenseParticipants: ExpenseParticipantRow[] = [];
  const settlementPayments: Array<{
    id: string;
    event_id: string;
    from_id: string;
    to_id: string;
    amount_cents: number;
    paid_at: string;
  }> = [];

  function runStatement(sql: string, params: unknown[]) {
    const normalized = sql.replace(/\s+/g, " ").trim();

    if (normalized === "PRAGMA foreign_keys = ON") {
      return { results: [], success: true };
    }

    if (
      normalized ===
      "SELECT id, title, description, status, settlement_mode, central_participant_id, created_at FROM events WHERE id = ?"
    ) {
      return { results: events.filter((e) => e.id === params[0]), success: true };
    }

    if (
      normalized.startsWith(
        "SELECT e.id, e.title, e.description, e.status, e.created_at,",
      ) &&
      normalized.includes("WHERE e.id IN (")
    ) {
      const idSet = new Set(params.map(String));
      const matched = events
        .filter((e) => idSet.has(e.id))
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map((e) => ({
          id: e.id,
          title: e.title,
          description: e.description,
          status: e.status,
          created_at: e.created_at,
          participant_count: participants.filter((p) => p.event_id === e.id).length,
          expense_count: expenses.filter((ex) => ex.event_id === e.id).length,
          total_spent_cents: expenses
            .filter((ex) => ex.event_id === e.id)
            .reduce((sum, ex) => sum + ex.amount_cents, 0),
        }));
      return { results: matched, success: true };
    }

    if (normalized === "UPDATE events SET title = ?, description = ? WHERE id = ?") {
      const ev = events.find((e) => e.id === params[2]);
      if (!ev) {
        return { results: [], success: true, meta: { changes: 0 } };
      }
      ev.title = String(params[0]);
      ev.description = (params[1] as string | null) ?? null;
      return { results: [], success: true, meta: { changes: 1 } };
    }

    if (
      normalized ===
      "UPDATE events SET settlement_mode = ?, central_participant_id = ? WHERE id = ?"
    ) {
      const ev = events.find((e) => e.id === params[2]);
      if (!ev) {
        return { results: [], success: true, meta: { changes: 0 } };
      }
      ev.settlement_mode = params[0] as "minimized" | "centralized";
      ev.central_participant_id = (params[1] as string | null) ?? null;
      return { results: [], success: true, meta: { changes: 1 } };
    }

    if (
      normalized ===
      "UPDATE events SET settlement_mode = 'minimized', central_participant_id = NULL WHERE id = ? AND central_participant_id = ?"
    ) {
      const ev = events.find(
        (e) => e.id === params[0] && e.central_participant_id === params[1],
      );
      if (ev) {
        ev.settlement_mode = "minimized";
        ev.central_participant_id = null;
      }
      return { results: [], success: true };
    }

    if (
      normalized ===
      "INSERT INTO events (id, title, description, status, created_at) VALUES (?, ?, ?, 'open', ?)"
    ) {
      events.push({
        id: String(params[0]),
        title: String(params[1]),
        description: (params[2] as string | null) ?? null,
        status: "open",
        settlement_mode: "minimized",
        central_participant_id: null,
        created_at: String(params[3]),
      });
      return { results: [], success: true };
    }

    if (normalized === "SELECT id, status FROM events WHERE id = ?") {
      return {
        results: events.filter((e) => e.id === params[0]).map((e) => ({ id: e.id, status: e.status })),
        success: true,
      };
    }

    if (normalized === "SELECT id FROM events WHERE id = ?") {
      return {
        results: events.filter((e) => e.id === params[0]).map((e) => ({ id: e.id })),
        success: true,
      };
    }

    if (
      normalized ===
      "SELECT id, event_id, name, pix_key, pix_key_error FROM participants WHERE event_id = ? ORDER BY rowid ASC"
    ) {
      return { results: participants.filter((p) => p.event_id === params[0]), success: true };
    }

    if (normalized === "SELECT id FROM participants WHERE event_id = ?") {
      return {
        results: participants.filter((p) => p.event_id === params[0]).map((p) => ({ id: p.id })),
        success: true,
      };
    }

    if (normalized === "SELECT id, name FROM participants WHERE event_id = ?") {
      return {
        results: participants
          .filter((p) => p.event_id === params[0])
          .map((p) => ({ id: p.id, name: p.name })),
        success: true,
      };
    }

    if (normalized === "SELECT id, name, pix_key FROM participants WHERE id = ? AND event_id = ?") {
      return {
        results: participants
          .filter((p) => p.id === params[0] && p.event_id === params[1])
          .map((p) => ({ id: p.id, name: p.name, pix_key: p.pix_key })),
        success: true,
      };
    }

    if (
      normalized ===
      "SELECT id, name, pix_key, pix_key_error FROM participants WHERE id = ? AND event_id = ?"
    ) {
      return {
        results: participants
          .filter((p) => p.id === params[0] && p.event_id === params[1])
          .map((p) => ({
            id: p.id,
            name: p.name,
            pix_key: p.pix_key,
            pix_key_error: p.pix_key_error,
          })),
        success: true,
      };
    }

    if (normalized === "SELECT id FROM participants WHERE id = ? AND event_id = ?") {
      return {
        results: participants
          .filter((p) => p.id === params[0] && p.event_id === params[1])
          .map((p) => ({ id: p.id })),
        success: true,
      };
    }

    if (normalized === "DELETE FROM settlement_payments WHERE event_id = ? AND (from_id = ? OR to_id = ?)") {
      return { results: [], success: true };
    }

    if (normalized === "DELETE FROM expenses WHERE event_id = ? AND paid_by_id = ?") {
      const removedExpenseIds = new Set(
        expenses
          .filter((e) => e.event_id === params[0] && e.paid_by_id === params[1])
          .map((e) => e.id),
      );
      for (let i = expenses.length - 1; i >= 0; i--) {
        if (removedExpenseIds.has(expenses[i].id)) expenses.splice(i, 1);
      }
      for (let i = expenseParticipants.length - 1; i >= 0; i--) {
        if (removedExpenseIds.has(expenseParticipants[i].expense_id)) {
          expenseParticipants.splice(i, 1);
        }
      }
      return { results: [], success: true };
    }

    if (normalized === "DELETE FROM expense_participants WHERE participant_id = ?") {
      for (let i = expenseParticipants.length - 1; i >= 0; i--) {
        if (expenseParticipants[i].participant_id === params[0]) {
          expenseParticipants.splice(i, 1);
        }
      }
      return { results: [], success: true };
    }

    if (
      normalized ===
      "DELETE FROM expenses WHERE event_id = ? AND NOT EXISTS (SELECT 1 FROM expense_participants ep WHERE ep.expense_id = expenses.id)"
    ) {
      for (let i = expenses.length - 1; i >= 0; i--) {
        const exp = expenses[i];
        if (
          exp.event_id === params[0] &&
          !expenseParticipants.some((ep) => ep.expense_id === exp.id)
        ) {
          expenses.splice(i, 1);
        }
      }
      return { results: [], success: true };
    }

    if (normalized === "DELETE FROM participants WHERE id = ? AND event_id = ?") {
      for (let i = participants.length - 1; i >= 0; i--) {
        if (participants[i].id === params[0] && participants[i].event_id === params[1]) {
          participants.splice(i, 1);
        }
      }
      return { results: [], success: true };
    }

    if (
      normalized ===
      "UPDATE participants SET name = ?, pix_key = ?, pix_key_error = ? WHERE id = ? AND event_id = ?"
    ) {
      const p = participants.find((row) => row.id === params[3] && row.event_id === params[4]);
      if (p) {
        p.name = String(params[0]);
        p.pix_key = (params[1] as string | null) ?? null;
        p.pix_key_error = Number(params[2]);
      }
      return { results: [], success: true };
    }

    if (
      normalized ===
      "UPDATE participants SET pix_key = ?, pix_key_error = 0 WHERE id = ? AND event_id = ?"
    ) {
      const p = participants.find((row) => row.id === params[1] && row.event_id === params[2]);
      if (p) {
        p.pix_key = (params[0] as string | null) ?? null;
        p.pix_key_error = 0;
      }
      return { results: [], success: true };
    }

    if (
      normalized === "UPDATE participants SET pix_key_error = ? WHERE id = ? AND event_id = ?"
    ) {
      const p = participants.find((row) => row.id === params[1] && row.event_id === params[2]);
      if (p) {
        p.pix_key_error = Number(params[0]);
      }
      return { results: [], success: true };
    }

    if (
      normalized ===
      "SELECT id, event_id, paid_by_id, description, amount_cents, created_at FROM expenses WHERE event_id = ? ORDER BY created_at DESC"
    ) {
      return {
        results: expenses
          .filter((e) => e.event_id === params[0])
          .sort((a, b) => b.created_at.localeCompare(a.created_at)),
        success: true,
      };
    }

    if (
      normalized ===
      "SELECT ep.expense_id, ep.participant_id FROM expense_participants ep INNER JOIN expenses ex ON ex.id = ep.expense_id WHERE ex.event_id = ?"
    ) {
      const eventExpenseIds = new Set(expenses.filter((e) => e.event_id === params[0]).map((e) => e.id));
      return {
        results: expenseParticipants.filter((ep) => eventExpenseIds.has(ep.expense_id)),
        success: true,
      };
    }

    if (
      normalized ===
      "SELECT id, event_id, from_id, to_id, amount_cents, paid_at FROM settlement_payments WHERE event_id = ?"
    ) {
      return {
        results: settlementPayments.filter((sp) => sp.event_id === params[0]),
        success: true,
      };
    }

    if (
      normalized ===
      "INSERT OR IGNORE INTO settlement_payments (id, event_id, from_id, to_id, amount_cents, paid_at) VALUES (?, ?, ?, ?, ?, ?)"
    ) {
      const exists = settlementPayments.some(
        (sp) =>
          sp.event_id === params[1] &&
          sp.from_id === params[2] &&
          sp.to_id === params[3] &&
          sp.amount_cents === Number(params[4]),
      );
      if (!exists) {
        settlementPayments.push({
          id: String(params[0]),
          event_id: String(params[1]),
          from_id: String(params[2]),
          to_id: String(params[3]),
          amount_cents: Number(params[4]),
          paid_at: String(params[5]),
        });
      }
      return { results: [], success: true };
    }

    if (
      normalized ===
      "DELETE FROM settlement_payments WHERE event_id = ? AND from_id = ? AND to_id = ? AND amount_cents = ?"
    ) {
      for (let i = settlementPayments.length - 1; i >= 0; i--) {
        const sp = settlementPayments[i];
        if (
          sp.event_id === params[0] &&
          sp.from_id === params[1] &&
          sp.to_id === params[2] &&
          sp.amount_cents === Number(params[3])
        ) {
          settlementPayments.splice(i, 1);
        }
      }
      return { results: [], success: true };
    }

    if (normalized === "SELECT id, paid_by_id FROM expenses WHERE id = ? AND event_id = ?") {
      return {
        results: expenses
          .filter((e) => e.id === params[0] && e.event_id === params[1])
          .map((e) => ({ id: e.id, paid_by_id: e.paid_by_id })),
        success: true,
      };
    }

    if (normalized === "INSERT INTO participants (id, event_id, name, pix_key) VALUES (?, ?, ?, ?)") {
      participants.push({
        id: String(params[0]),
        event_id: String(params[1]),
        name: String(params[2]),
        pix_key: (params[3] as string | null) ?? null,
        pix_key_error: 0,
      });
      return { results: [], success: true };
    }

    if (
      normalized ===
      "INSERT OR IGNORE INTO expense_participants (expense_id, participant_id) SELECT id, ? FROM expenses WHERE event_id = ? AND split_all = 1"
    ) {
      const participantId = String(params[0]);
      const eventId = String(params[1]);
      for (const exp of expenses) {
        if (exp.event_id === eventId && exp.split_all === 1) {
          const exists = expenseParticipants.some(
            (ep) => ep.expense_id === exp.id && ep.participant_id === participantId,
          );
          if (!exists) {
            expenseParticipants.push({ expense_id: exp.id, participant_id: participantId });
          }
        }
      }
      return { results: [], success: true };
    }

    if (
      normalized ===
      "INSERT INTO expenses (id, event_id, paid_by_id, description, amount_cents, created_at, split_all) VALUES (?, ?, ?, ?, ?, ?, ?)"
    ) {
      expenses.push({
        id: String(params[0]),
        event_id: String(params[1]),
        paid_by_id: String(params[2]),
        description: String(params[3]),
        amount_cents: Number(params[4]),
        created_at: String(params[5]),
        split_all: Number(params[6]),
      });
      return { results: [], success: true };
    }

    if (
      normalized ===
      "UPDATE expenses SET description = ?, amount_cents = ?, paid_by_id = ?, split_all = ? WHERE id = ? AND event_id = ?"
    ) {
      const exp = expenses.find((e) => e.id === params[4] && e.event_id === params[5]);
      if (exp) {
        exp.description = String(params[0]);
        exp.amount_cents = Number(params[1]);
        exp.paid_by_id = String(params[2]);
        exp.split_all = Number(params[3]);
      }
      return { results: [], success: true };
    }

    if (normalized === "DELETE FROM expense_participants WHERE expense_id = ?") {
      for (let i = expenseParticipants.length - 1; i >= 0; i--) {
        if (expenseParticipants[i].expense_id === params[0]) {
          expenseParticipants.splice(i, 1);
        }
      }
      return { results: [], success: true };
    }

    if (normalized === "INSERT INTO expense_participants (expense_id, participant_id) VALUES (?, ?)") {
      expenseParticipants.push({
        expense_id: String(params[0]),
        participant_id: String(params[1]),
      });
      return { results: [], success: true };
    }

    if (normalized === "UPDATE events SET status = ? WHERE id = ?") {
      const ev = events.find((e) => e.id === params[1]);
      if (!ev) {
        return { results: [], success: true, meta: { changes: 0 } };
      }
      ev.status = String(params[0]) as "open" | "closed";
      return { results: [], success: true, meta: { changes: 1 } };
    }

    if (normalized === "SELECT title, description FROM events WHERE id = ?") {
      return {
        results: events
          .filter((e) => e.id === params[0])
          .map((e) => ({ title: e.title, description: e.description })),
        success: true,
      };
    }

    throw new Error(`Query não suportada no mock D1: ${normalized}`);
  }

  function makePrepared(sql: string, params: unknown[] = []) {
    return {
      bind(...nextParams: unknown[]) {
        return makePrepared(sql, nextParams);
      },
      async first<T>() {
        const res = runStatement(sql, params);
        return (res.results[0] as T | undefined) ?? null;
      },
      async all<T>() {
        const res = runStatement(sql, params);
        return { results: res.results as T[], success: true };
      },
      async run() {
        return runStatement(sql, params);
      },
      _execute() {
        return runStatement(sql, params);
      },
    };
  }

  return {
    prepare(sql: string) {
      return makePrepared(sql);
    },
    async batch(statements: Array<{ _execute: () => unknown }>) {
      return statements.map((stmt) => stmt._execute());
    },
  } as unknown as D1Database;
}

async function createAdminEnv() {
  const secret = "test-session-secret";
  const adminEmail = "admin@example.com";
  const token = await signSessionToken(adminEmail, secret);
  const env: Bindings = {
    DB: createMockD1(),
    GOOGLE_CLIENT_ID: "test-client-id",
    ADMIN_EMAIL: adminEmail,
    SESSION_SECRET: secret,
    enableLoginBypass: "false",
  };
  return { env, cookie: `raxide_session=${token}` };
}

describe("Worker API - rateio automático e seleção de pagador pelo admin", () => {
  it("inclui novas pessoas automaticamente apenas nas despesas marcadas para todos", async () => {
    const { env, cookie } = await createAdminEnv();

    // 1. Cria despesa com todos marcados (p1 e p2) -> split_all = 1
    const resAll = await app.fetch(
      new Request("http://127.0.0.1:8787/api/events/evt-1/expenses", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookie,
        },
        body: JSON.stringify({
          description: "Picanha",
          amountCents: 12000,
          paidById: "p2",
          splitAmongIds: ["p1", "p2"],
        }),
      }),
      env,
    );
    expect(resAll.status).toBe(201);

    // 2. Cria despesa com p2 explicitamente desmarcado (apenas p1) -> split_all = 0
    const resPartial = await app.fetch(
      new Request("http://127.0.0.1:8787/api/events/evt-1/expenses", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookie,
        },
        body: JSON.stringify({
          description: "Cerveja",
          amountCents: 6000,
          paidById: "p1",
          splitAmongIds: ["p1"],
        }),
      }),
      env,
    );
    expect(resPartial.status).toBe(201);

    // 3. Adiciona nova pessoa (p3)
    const resAdd = await app.fetch(
      new Request("http://127.0.0.1:8787/api/admin/events/evt-1/participants", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookie,
        },
        body: JSON.stringify({ name: "Carlos" }),
      }),
      env,
    );
    expect(resAdd.status).toBe(201);
    const { participant: carlos } = (await resAdd.json()) as { participant: { id: string } };

    // 4. Verifica detalhes do evento após adicionar Carlos
    const resEvent = await app.fetch(new Request("http://127.0.0.1:8787/api/events/evt-1"), env);
    expect(resEvent.status).toBe(200);
    const { event } = (await resEvent.json()) as { event: EventDetail };

    const picanha = event.expenses.find((e) => e.description === "Picanha")!;
    const cerveja = event.expenses.find((e) => e.description === "Cerveja")!;

    // Picanha foi lançada por p2 (Ana) e deve incluir Carlos automaticamente (12000 / 3 = 4000 cada)
    expect(picanha.paidById).toBe("p2");
    expect(picanha.splitAmongIds).toEqual(["p1", "p2", carlos.id]);

    // Cerveja tinha Ana desmarcada, então Carlos não entra automaticamente
    expect(cerveja.splitAmongIds).toEqual(["p1"]);

    const carlosBalance = event.summary.balances.find((b) => b.participantId === carlos.id)!;
    expect(carlosBalance.totalOwedCents).toBe(4000);
  });

  it("atualiza split_all quando uma despesa editada passa a incluir todos os participantes", async () => {
    const { env, cookie } = await createAdminEnv();

    // Cria despesa parcial (só p1)
    const createRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/events/evt-1/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          description: "Carvão",
          amountCents: 3000,
          paidById: "p1",
          splitAmongIds: ["p1"],
        }),
      }),
      env,
    );
    const created = (await createRes.json()) as { event: EventDetail };
    const expenseId = created.event.expenses[0].id;

    // Edita para marcar todos (p1 e p2)
    const updateRes = await app.fetch(
      new Request(`http://127.0.0.1:8787/api/events/evt-1/expenses/${expenseId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          description: "Carvão",
          amountCents: 3000,
          paidById: "p2",
          splitAmongIds: ["p1", "p2"],
        }),
      }),
      env,
    );
    expect(updateRes.status).toBe(200);

    // Adiciona nova pessoa -> deve entrar em Carvão
    const addRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/admin/events/evt-1/participants", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ name: "Duda" }),
      }),
      env,
    );
    const { participant: duda } = (await addRes.json()) as { participant: { id: string } };

    const eventRes = await app.fetch(new Request("http://127.0.0.1:8787/api/events/evt-1"), env);
    const { event } = (await eventRes.json()) as { event: EventDetail };
    expect(event.expenses[0].splitAmongIds).toContain(duda.id);
    expect(event.expenses[0].paidById).toBe("p2");
  });

  it("bloqueia cadastro e renomeação de participantes com nomes iguais (case-insensitive)", async () => {
    const { env, cookie } = await createAdminEnv();

    // Tenta criar evento com dois Pedros
    const createDupEventRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/admin/events", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          title: "Pizza",
          participants: [{ name: "Pedro" }, { name: " pedro " }],
        }),
      }),
      env,
    );
    expect(createDupEventRes.status).toBe(400);

    // Tenta adicionar outro "pedro" no evt-1 (onde já existe "Pedro")
    const addDupRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/admin/events/evt-1/participants", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ name: "  pedro  " }),
      }),
      env,
    );
    expect(addDupRes.status).toBe(409);

    // Tenta renomear p2 (Ana) para "PEDRO"
    const renameDupRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/admin/events/evt-1/participants/p2", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ name: "PEDRO" }),
      }),
      env,
    );
    expect(renameDupRes.status).toBe(409);

    // Atualizar apenas o Pix do próprio Pedro sem mudar o nome continua permitido
    const updatePixRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/admin/events/evt-1/participants/p1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ pixKey: "pedro@pix" }),
      }),
      env,
    );
    expect(updatePixRes.status).toBe(200);
  });

  it("permite remover participante com despesas e rateios vinculados recalculando o evento", async () => {
    const { env, cookie } = await createAdminEnv();

    // p2 (Ana) paga Picanha dividida entre p1 e p2
    await app.fetch(
      new Request("http://127.0.0.1:8787/api/events/evt-1/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          description: "Picanha",
          amountCents: 10000,
          paidById: "p2",
          splitAmongIds: ["p1", "p2"],
        }),
      }),
      env,
    );

    // p1 (Pedro) paga Gelo dividido entre p1 e p2
    await app.fetch(
      new Request("http://127.0.0.1:8787/api/events/evt-1/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          description: "Gelo",
          amountCents: 2000,
          paidById: "p1",
          splitAmongIds: ["p1", "p2"],
        }),
      }),
      env,
    );

    // Remove p2 (Ana): Picanha (paga por p2) deve ser removida, e Gelo deve ficar só com p1
    const delRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/admin/events/evt-1/participants/p2", {
        method: "DELETE",
        headers: { Cookie: cookie },
      }),
      env,
    );
    expect(delRes.status).toBe(200);

    const eventRes = await app.fetch(new Request("http://127.0.0.1:8787/api/events/evt-1"), env);
    expect(eventRes.status).toBe(200);
    const { event } = (await eventRes.json()) as { event: EventDetail };

    expect(event.participants.map((p) => p.id)).toEqual(["p1"]);
    expect(event.expenses.map((e) => e.description)).toEqual(["Gelo"]);
    expect(event.expenses[0].splitAmongIds).toEqual(["p1"]);
    expect(event.summary.totalSpentCents).toBe(2000);
  });

  it("só permite marcar/desmarcar pago para participante envolvido na transferência ou admin", async () => {
    const { env, cookie } = await createAdminEnv();

    // Adiciona p3 (Carlos) e lança despesa onde p1 deve para p2
    await app.fetch(
      new Request("http://127.0.0.1:8787/api/admin/events/evt-1/participants", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ name: "Carlos" }),
      }),
      env,
    );

    const payload = JSON.stringify({ fromId: "p1", toId: "p2", amountCents: 5000 });

    // Sem identificação e sem admin -> 403
    const anonRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/events/evt-1/settlements/paid", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: payload,
      }),
      env,
    );
    expect(anonRes.status).toBe(403);

    // Terceiro não envolvido (p3) tentando marcar transferência p1 -> p2 -> 403
    const thirdPartyRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/events/evt-1/settlements/paid", {
        method: "PUT",
        headers: { "Content-Type": "application/json", "X-Participant-Id": "p3" },
        body: payload,
      }),
      env,
    );
    expect(thirdPartyRes.status).toBe(403);

    // Pagador (p1) pode marcar como pago -> 200
    const payerRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/events/evt-1/settlements/paid", {
        method: "PUT",
        headers: { "Content-Type": "application/json", "X-Participant-Id": "p1" },
        body: payload,
      }),
      env,
    );
    expect(payerRes.status).toBe(200);

    // Recebedor (p2) também pode marcar/desmarcar -> 200
    const receiverUnmarkRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/events/evt-1/settlements/paid", {
        method: "DELETE",
        headers: { "Content-Type": "application/json", "X-Participant-Id": "p2" },
        body: payload,
      }),
      env,
    );
    expect(receiverUnmarkRes.status).toBe(200);

    const receiverMarkRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/events/evt-1/settlements/paid", {
        method: "PUT",
        headers: { "Content-Type": "application/json", "X-Participant-Id": "p2" },
        body: payload,
      }),
      env,
    );
    expect(receiverMarkRes.status).toBe(200);

    // Terceiro não pode desmarcar -> 403
    const thirdPartyUnmarkRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/events/evt-1/settlements/paid", {
        method: "DELETE",
        headers: { "Content-Type": "application/json", "X-Participant-Id": "p3" },
        body: payload,
      }),
      env,
    );
    expect(thirdPartyUnmarkRes.status).toBe(403);

    // Admin pode desmarcar qualquer transferência -> 200
    const adminUnmarkRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/events/evt-1/settlements/paid", {
        method: "DELETE",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: payload,
      }),
      env,
    );
    expect(adminUnmarkRes.status).toBe(200);
  });

  it("aceita descrição de até 250 caracteres e rejeita acima de 250 na criação de evento", async () => {
    const { env, cookie } = await createAdminEnv();

    const tooLongRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/admin/events", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          title: "Festa",
          description: "a".repeat(251),
          participants: [{ name: "Pedro" }],
        }),
      }),
      env,
    );
    expect(tooLongRes.status).toBe(400);

    const validDesc = "a".repeat(250);
    const validRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/admin/events", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          title: "Festa",
          description: validDesc,
          participants: [{ name: "Pedro" }],
        }),
      }),
      env,
    );
    expect(validRes.status).toBe(201);
    const { event } = (await validRes.json()) as { event: EventDetail };
    expect(event.description).toBe(validDesc);
  });

  it("permite editar título e descrição do evento validando limite de 250 caracteres", async () => {
    const { env, cookie } = await createAdminEnv();

    const emptyTitleRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/admin/events/evt-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ title: "   ", description: "Nova desc" }),
      }),
      env,
    );
    expect(emptyTitleRes.status).toBe(400);

    const tooLongRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/admin/events/evt-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ title: "Novo nome", description: "x".repeat(251) }),
      }),
      env,
    );
    expect(tooLongRes.status).toBe(400);

    const notFoundRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/admin/events/nao-existe", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ title: "Novo nome", description: "Ok" }),
      }),
      env,
    );
    expect(notFoundRes.status).toBe(404);

    const okRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/admin/events/evt-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ title: "Churrasco Atualizado", description: "Chácara 12h" }),
      }),
      env,
    );
    expect(okRes.status).toBe(200);
    const body = (await okRes.json()) as {
      event: { id: string; title: string; description: string | null };
    };
    expect(body.event).toEqual({
      id: "evt-1",
      title: "Churrasco Atualizado",
      description: "Chácara 12h",
    });
  });

  it("retorna apenas eventos existentes no lookup público por IDs", async () => {
    const { env } = await createAdminEnv();

    const res = await app.fetch(
      new Request("http://127.0.0.1:8787/api/events/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventIds: ["evt-1", "inexistente", "evt-1"] }),
      }),
      env,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { events: Array<{ id: string; title: string }> };
    expect(body.events).toHaveLength(1);
    expect(body.events[0]).toMatchObject({ id: "evt-1", title: "Churrasco" });
  });

  it("permite autocadastro de convidado em evento aberto, inclui em split_all e bloqueia duplicidade", async () => {
    const { env, cookie } = await createAdminEnv();

    const expRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/events/evt-1/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          description: "Picanha",
          amountCents: 12000,
          paidById: "p1",
          splitAmongIds: ["p1", "p2"],
        }),
      }),
      env,
    );
    expect(expRes.status).toBe(201);

    const okRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/events/evt-1/participants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Carla", pixKey: "carla@pix" }),
      }),
      env,
    );
    expect(okRes.status).toBe(201);
    const created = (await okRes.json()) as {
      participant: { id: string; eventId: string; name: string; pixKey: string | null };
    };
    expect(created.participant).toMatchObject({
      eventId: "evt-1",
      name: "Carla",
      pixKey: "carla@pix",
    });

    const dupRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/events/evt-1/participants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "  carla  " }),
      }),
      env,
    );
    expect(dupRes.status).toBe(409);

    const eventRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/events/evt-1"),
      env,
    );
    expect(eventRes.status).toBe(200);
    const eventBody = (await eventRes.json()) as {
      event: {
        participants: Array<{ id: string; name: string }>;
        expenses: Array<{ id: string; splitAmongIds: string[] }>;
      };
    };
    expect(eventBody.event.participants.some((p) => p.id === created.participant.id)).toBe(true);
    expect(eventBody.event.expenses[0]?.splitAmongIds).toContain(created.participant.id);
  });

  it("bloqueia autocadastro de convidado em evento encerrado ou inexistente", async () => {
    const { env, cookie } = await createAdminEnv();

    const notFoundRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/events/nao-existe/participants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Carla" }),
      }),
      env,
    );
    expect(notFoundRes.status).toBe(404);

    await app.fetch(
      new Request("http://127.0.0.1:8787/api/admin/events/evt-1/status", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ status: "closed" }),
      }),
      env,
    );

    const closedRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/events/evt-1/participants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Carla" }),
      }),
      env,
    );
    expect(closedRes.status).toBe(403);
  });

  it("injeta título e meta tags Open Graph com o nome do evento em GET /e/:eventId", async () => {
    const { env, cookie } = await createAdminEnv();
    const baseHtml = `<!doctype html><html><head><title>Raxide — Racha simples entre amigos</title></head><body><div id="root"></div></body></html>`;
    const envWithAssets = {
      ...env,
      ASSETS: {
        fetch: async () =>
          new Response(baseHtml, {
            status: 200,
            headers: { "Content-Type": "text/html; charset=utf-8" },
          }),
      } as unknown as Fetcher,
    };

    await app.fetch(
      new Request("http://127.0.0.1:8787/api/admin/events/evt-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ title: "Churrasco & <Pizza>", description: "Sábado 19h" }),
      }),
      envWithAssets,
    );

    const res = await app.fetch(
      new Request("https://raxide.casa199.com.br/e/evt-1"),
      envWithAssets,
    );
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("<title>Raxide - Churrasco &amp; &lt;Pizza&gt;</title>");
    expect(html).toContain('<meta property="og:title" content="Raxide - Churrasco &amp; &lt;Pizza&gt;" />');
    expect(html).toContain('<meta property="og:description" content="Sábado 19h" />');
    expect(html).toContain('<meta property="og:url" content="https://raxide.casa199.com.br/e/evt-1" />');
  });

  it("permite participante cadastrar a própria chave Pix uma única vez, mesmo com evento fechado", async () => {
    const { env, cookie } = await createAdminEnv();

    // Fecha o evento como admin
    const closeRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/admin/events/evt-1/status", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ status: "closed" }),
      }),
      env,
    );
    expect(closeRes.status).toBe(200);

    // Sem X-Participant-Id ou tentando cadastrar para outro participante -> 403
    const otherRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/events/evt-1/participants/p2/pix", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "X-Participant-Id": "p1",
        },
        body: JSON.stringify({ pixKey: "ana@pix.com" }),
      }),
      env,
    );
    expect(otherRes.status).toBe(403);

    // Chave vazia -> 400
    const emptyRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/events/evt-1/participants/p1/pix", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "X-Participant-Id": "p1",
        },
        body: JSON.stringify({ pixKey: "   " }),
      }),
      env,
    );
    expect(emptyRes.status).toBe(400);

    // Cadastro único com evento fechado -> 200
    const registerRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/events/evt-1/participants/p1/pix", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "X-Participant-Id": "p1",
        },
        body: JSON.stringify({ pixKey: "  pedro@pix.com  " }),
      }),
      env,
    );
    expect(registerRes.status).toBe(200);
    const registered = (await registerRes.json()) as {
      participant: { id: string; pixKey: string | null };
    };
    expect(registered.participant.pixKey).toBe("pedro@pix.com");

    // Tentativa de alterar novamente pelo próprio participante -> 403
    const overwriteRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/events/evt-1/participants/p1/pix", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "X-Participant-Id": "p1",
        },
        body: JSON.stringify({ pixKey: "outra@pix.com" }),
      }),
      env,
    );
    expect(overwriteRes.status).toBe(403);

    // Admin ainda consegue alterar uma chave já cadastrada -> 200
    const adminUpdateRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/admin/events/evt-1/participants/p1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ pixKey: "pedro-novo@pix.com" }),
      }),
      env,
    );
    expect(adminUpdateRes.status).toBe(200);
    const adminUpdated = (await adminUpdateRes.json()) as {
      participant: { pixKey: string | null };
    };
    expect(adminUpdated.participant.pixKey).toBe("pedro-novo@pix.com");
  });

  it("permite participante sinalizar que o próprio Pix está errado e limpa pendência quando admin corrige", async () => {
    const { env, cookie } = await createAdminEnv();

    // Sem chave Pix cadastrada -> 400
    const noPixRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/events/evt-1/participants/p1/pix-error", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "X-Participant-Id": "p1",
        },
        body: JSON.stringify({ hasError: true }),
      }),
      env,
    );
    expect(noPixRes.status).toBe(400);

    // Cadastra chave Pix e cria despesa para gerar transferência para p1
    await app.fetch(
      new Request("http://127.0.0.1:8787/api/events/evt-1/participants/p1/pix", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "X-Participant-Id": "p1",
        },
        body: JSON.stringify({ pixKey: "errado@pix.com" }),
      }),
      env,
    );
    await app.fetch(
      new Request("http://127.0.0.1:8787/api/events/evt-1/expenses", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Participant-Id": "p1",
        },
        body: JSON.stringify({
          description: "Carne",
          amountCents: 10000,
          paidById: "p1",
          splitAmongIds: ["p1", "p2"],
        }),
      }),
      env,
    );

    // Fecha o evento
    await app.fetch(
      new Request("http://127.0.0.1:8787/api/admin/events/evt-1/status", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ status: "closed" }),
      }),
      env,
    );

    // Outro participante não pode sinalizar erro no Pix de p1 -> 403
    const forbiddenRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/events/evt-1/participants/p1/pix-error", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "X-Participant-Id": "p2",
        },
        body: JSON.stringify({ hasError: true }),
      }),
      env,
    );
    expect(forbiddenRes.status).toBe(403);

    // p1 sinaliza que o próprio Pix está errado mesmo com evento fechado -> 200
    const flagRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/events/evt-1/participants/p1/pix-error", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "X-Participant-Id": "p1",
        },
        body: JSON.stringify({ hasError: true }),
      }),
      env,
    );
    expect(flagRes.status).toBe(200);

    // GET /api/events/evt-1 reflete toPixKeyError = true na transferência
    const detailRes1 = await app.fetch(new Request("http://127.0.0.1:8787/api/events/evt-1"), env);
    const detail1 = (await detailRes1.json()) as { event: EventDetail };
    expect(detail1.event.summary.transfers[0].toPixKeyError).toBe(true);

    // Admin corrige a chave Pix -> limpa pixKeyError automaticamente
    const fixRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/admin/events/evt-1/participants/p1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ pixKey: "correto@pix.com" }),
      }),
      env,
    );
    expect(fixRes.status).toBe(200);

    const detailRes2 = await app.fetch(new Request("http://127.0.0.1:8787/api/events/evt-1"), env);
    const detail2 = (await detailRes2.json()) as { event: EventDetail };
    expect(detail2.event.summary.transfers[0].toPixKey).toBe("correto@pix.com");
    expect(detail2.event.summary.transfers[0].toPixKeyError).toBe(false);
  });

  it("permite ao admin configurar divisão centralizada e recalcula transferências", async () => {
    const { env, cookie } = await createAdminEnv();

    // Adiciona p3
    const addP3 = await app.fetch(
      new Request("http://127.0.0.1:8787/api/admin/events/evt-1/participants", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ name: "Caio" }),
      }),
      env,
    );
    const { participant: p3 } = (await addP3.json()) as { participant: { id: string } };

    // Despesa de p2 dividida entre p2 e p3 (p1 não participa)
    await app.fetch(
      new Request("http://127.0.0.1:8787/api/events/evt-1/expenses", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Participant-Id": "p2",
        },
        body: JSON.stringify({
          description: "Bebidas",
          amountCents: 6000,
          paidById: "p2",
          splitAmongIds: ["p2", p3.id],
        }),
      }),
      env,
    );

    // Sem auth admin -> 401
    const unauth = await app.fetch(
      new Request("http://127.0.0.1:8787/api/admin/events/evt-1/settlement-mode", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ settlementMode: "centralized", centralParticipantId: "p1" }),
      }),
      env,
    );
    expect(unauth.status).toBe(401);

    // Participante central inválido -> 400
    const invalidRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/admin/events/evt-1/settlement-mode", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ settlementMode: "centralized", centralParticipantId: "nao-existe" }),
      }),
      env,
    );
    expect(invalidRes.status).toBe(400);

    // Configura divisão centralizada em p1
    const setCentralRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/admin/events/evt-1/settlement-mode", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ settlementMode: "centralized", centralParticipantId: "p1" }),
      }),
      env,
    );
    expect(setCentralRes.status).toBe(200);

    // GET /api/events/evt-1 agora retorna transferências centralizadas em p1
    const detailRes = await app.fetch(new Request("http://127.0.0.1:8787/api/events/evt-1"), env);
    const detail = (await detailRes.json()) as { event: EventDetail };
    expect(detail.event.settlementMode).toBe("centralized");
    expect(detail.event.centralParticipantId).toBe("p1");
    expect(detail.event.summary.transfers).toEqual([
      expect.objectContaining({ fromId: p3.id, toId: "p1", amountCents: 3000 }),
      expect.objectContaining({ fromId: "p1", toId: "p2", amountCents: 3000 }),
    ]);

    // Volta para modo mínimo
    const resetRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/admin/events/evt-1/settlement-mode", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ settlementMode: "minimized" }),
      }),
      env,
    );
    expect(resetRes.status).toBe(200);

    const detailRes2 = await app.fetch(new Request("http://127.0.0.1:8787/api/events/evt-1"), env);
    const detail2 = (await detailRes2.json()) as { event: EventDetail };
    expect(detail2.event.settlementMode).toBe("minimized");
    expect(detail2.event.centralParticipantId).toBeNull();
    expect(detail2.event.summary.transfers).toEqual([
      expect.objectContaining({ fromId: p3.id, toId: "p2", amountCents: 3000 }),
    ]);

    // Fecha o evento -> não permite mais alterar modo de divisão (403)
    await app.fetch(
      new Request("http://127.0.0.1:8787/api/admin/events/evt-1/status", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ status: "closed" }),
      }),
      env,
    );
    const lockedRes = await app.fetch(
      new Request("http://127.0.0.1:8787/api/admin/events/evt-1/settlement-mode", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ settlementMode: "centralized", centralParticipantId: "p1" }),
      }),
      env,
    );
    expect(lockedRes.status).toBe(403);
  });
});
