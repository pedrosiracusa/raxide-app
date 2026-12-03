import { calculateEventSummary } from "../shared/settlement";
import type {
  AdminEventListItem,
  EventDetail,
  EventStatus,
  Expense,
  Participant,
  SettlementMode,
  SettlementPaymentRecord,
} from "../shared/types";

export function generateHighEntropyId(): string {
  // 128 bits de entropia (UUID sem hifens = 32 caracteres hexadecimais)
  return crypto.randomUUID().replace(/-/g, "");
}

export function generateShortId(): string {
  return crypto.randomUUID();
}

interface AdminEventRow {
  id: string;
  title: string;
  description: string | null;
  status: EventStatus;
  created_at: string;
  participant_count: number;
  expense_count: number;
  total_spent_cents: number;
}

const ADMIN_EVENT_SELECT = `SELECT
  e.id,
  e.title,
  e.description,
  e.status,
  e.created_at,
  (SELECT COUNT(*) FROM participants p WHERE p.event_id = e.id) AS participant_count,
  (SELECT COUNT(*) FROM expenses ex WHERE ex.event_id = e.id) AS expense_count,
  (SELECT COALESCE(SUM(ex.amount_cents), 0) FROM expenses ex WHERE ex.event_id = e.id) AS total_spent_cents
FROM events e`;

function mapAdminEventRow(row: AdminEventRow): AdminEventListItem {
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? null,
    status: row.status,
    createdAt: row.created_at,
    participantCount: Number(row.participant_count),
    expenseCount: Number(row.expense_count),
    totalSpentCents: Number(row.total_spent_cents),
  };
}

export async function listAdminEvents(db: D1Database): Promise<AdminEventListItem[]> {
  const { results } = await db
    .prepare(`${ADMIN_EVENT_SELECT} ORDER BY e.created_at DESC`)
    .all<AdminEventRow>();

  return results.map(mapAdminEventRow);
}

export async function listEventsByIds(
  db: D1Database,
  eventIds: string[],
): Promise<AdminEventListItem[]> {
  const uniqueIds = Array.from(new Set(eventIds.map((id) => id.trim()).filter(Boolean))).slice(
    0,
    30,
  );
  if (uniqueIds.length === 0) return [];

  const placeholders = uniqueIds.map(() => "?").join(", ");
  const { results } = await db
    .prepare(`${ADMIN_EVENT_SELECT} WHERE e.id IN (${placeholders}) ORDER BY e.created_at DESC`)
    .bind(...uniqueIds)
    .all<AdminEventRow>();

  return results.map(mapAdminEventRow);
}

export async function getEventDetail(db: D1Database, eventId: string): Promise<EventDetail | null> {
  const eventRow = await db
    .prepare(
      "SELECT id, title, description, status, settlement_mode, central_participant_id, created_at FROM events WHERE id = ?",
    )
    .bind(eventId)
    .first<{
      id: string;
      title: string;
      description: string | null;
      status: EventStatus;
      settlement_mode: SettlementMode;
      central_participant_id: string | null;
      created_at: string;
    }>();

  if (!eventRow) return null;

  const [participantsRes, expensesRes, splitRes, paymentsRes] = await Promise.all([
    db
      .prepare(
        "SELECT id, event_id, name, pix_key, pix_key_error FROM participants WHERE event_id = ? ORDER BY rowid ASC",
      )
      .bind(eventId)
      .all<{
        id: string;
        event_id: string;
        name: string;
        pix_key: string | null;
        pix_key_error: number;
      }>(),
    db
      .prepare(
        "SELECT id, event_id, paid_by_id, description, amount_cents, created_at FROM expenses WHERE event_id = ? ORDER BY created_at DESC",
      )
      .bind(eventId)
      .all<{
        id: string;
        event_id: string;
        paid_by_id: string;
        description: string;
        amount_cents: number;
        created_at: string;
      }>(),
    db
      .prepare(
        `SELECT ep.expense_id, ep.participant_id
         FROM expense_participants ep
         INNER JOIN expenses ex ON ex.id = ep.expense_id
         WHERE ex.event_id = ?`,
      )
      .bind(eventId)
      .all<{ expense_id: string; participant_id: string }>(),
    db
      .prepare(
        "SELECT id, event_id, from_id, to_id, amount_cents, paid_at FROM settlement_payments WHERE event_id = ?",
      )
      .bind(eventId)
      .all<{
        id: string;
        event_id: string;
        from_id: string;
        to_id: string;
        amount_cents: number;
        paid_at: string;
      }>(),
  ]);

  const participants: Participant[] = participantsRes.results.map((p) => ({
    id: p.id,
    eventId: p.event_id,
    name: p.name,
    pixKey: p.pix_key,
    pixKeyError: Boolean(p.pix_key_error),
  }));

  const splitByExpense = new Map<string, string[]>();
  for (const row of splitRes.results) {
    const list = splitByExpense.get(row.expense_id) ?? [];
    list.push(row.participant_id);
    splitByExpense.set(row.expense_id, list);
  }

  const expenses: Expense[] = expensesRes.results.map((e) => ({
    id: e.id,
    eventId: e.event_id,
    paidById: e.paid_by_id,
    description: e.description,
    amountCents: Number(e.amount_cents),
    createdAt: e.created_at,
    splitAmongIds: splitByExpense.get(e.id) ?? [],
  }));

  const paidRecords: SettlementPaymentRecord[] = paymentsRes.results.map((r) => ({
    id: r.id,
    eventId: r.event_id,
    fromId: r.from_id,
    toId: r.to_id,
    amountCents: Number(r.amount_cents),
    paidAt: r.paid_at,
  }));

  const settlementMode: SettlementMode = eventRow.settlement_mode ?? "minimized";
  const centralParticipantId = eventRow.central_participant_id ?? null;

  const summary = calculateEventSummary(participants, expenses, paidRecords, {
    mode: settlementMode,
    centralParticipantId,
  });

  return {
    id: eventRow.id,
    title: eventRow.title,
    description: eventRow.description ?? null,
    status: eventRow.status,
    settlementMode,
    centralParticipantId,
    createdAt: eventRow.created_at,
    participants,
    expenses,
    summary,
  };
}
