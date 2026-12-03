import { Hono } from "hono";
import { getCookie } from "hono/cookie";
import type { EventStatus, SettlementMode } from "../shared/types";
import {
  buildSessionCookieHeader,
  isSecureRequest,
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifyGoogleIdToken,
  verifySessionToken,
} from "./auth";
import {
  generateHighEntropyId,
  generateShortId,
  getEventDetail,
  listAdminEvents,
  listEventsByIds,
} from "./db";
import type { Bindings } from "./env";
import { injectEventMetaTags } from "./html";

type AppVariables = {
  adminEmail: string | null;
};

export const app = new Hono<{ Bindings: Bindings; Variables: AppVariables }>();

app.use("/api/*", async (c, next) => {
  c.header("X-Robots-Tag", "noindex, nofollow, noarchive");
  await c.env.DB.prepare("PRAGMA foreign_keys = ON").run();
  const token = getCookie(c, SESSION_COOKIE_NAME);
  if (token && c.env.SESSION_SECRET && c.env.ADMIN_EMAIL) {
    const session = await verifySessionToken(token, c.env.SESSION_SECRET);
    if (session && session.email.toLowerCase() === c.env.ADMIN_EMAIL.toLowerCase()) {
      c.set("adminEmail", session.email);
      await next();
      return;
    }
  }
  c.set("adminEmail", null);
  await next();
});

function normalizeParticipantName(name: string): string {
  return name.trim().toLowerCase();
}

function isLoginBypassAllowed(env: Bindings, reqUrl: string): boolean {
  if (env.enableLoginBypass !== "true") return false;
  try {
    const host = new URL(reqUrl).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "0.0.0.0";
  } catch {
    return false;
  }
}

app.get("/api/config", (c) => {
  return c.json({
    googleClientId: c.env.GOOGLE_CLIENT_ID || "",
    enableLoginBypass: isLoginBypassAllowed(c.env, c.req.url),
  });
});

app.get("/api/auth/me", (c) => {
  const adminEmail = c.get("adminEmail");
  if (!adminEmail) {
    return c.json({ authenticated: false, email: null });
  }
  return c.json({ authenticated: true, email: adminEmail });
});

app.post("/api/auth/google", async (c) => {
  let body: { idToken?: string };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Corpo JSON inválido" }, 400);
  }

  if (!body.idToken) {
    return c.json({ error: "idToken é obrigatório" }, 401);
  }

  if (!c.env.GOOGLE_CLIENT_ID || !c.env.ADMIN_EMAIL || !c.env.SESSION_SECRET) {
    return c.json({ error: "Configuração de autenticação incompleta no servidor" }, 500);
  }

  let payload;
  try {
    payload = await verifyGoogleIdToken(body.idToken, c.env.GOOGLE_CLIENT_ID);
  } catch (err) {
    return c.json({ error: (err as Error).message || "Token inválido" }, 401);
  }

  if (payload.email.toLowerCase() !== c.env.ADMIN_EMAIL.toLowerCase()) {
    return c.json({ error: "E-mail não autorizado para administração" }, 403);
  }

  const sessionToken = await signSessionToken(payload.email, c.env.SESSION_SECRET);
  const secure = isSecureRequest(c.req.url);
  c.header("Set-Cookie", buildSessionCookieHeader(sessionToken, secure));

  return c.json({ email: payload.email });
});

app.post("/api/auth/dev-login", async (c) => {
  if (!isLoginBypassAllowed(c.env, c.req.url)) {
    return c.json({ error: "Login bypass desabilitado" }, 403);
  }
  if (!c.env.ADMIN_EMAIL || !c.env.SESSION_SECRET) {
    return c.json({ error: "ADMIN_EMAIL ou SESSION_SECRET não configurado" }, 500);
  }

  const sessionToken = await signSessionToken(c.env.ADMIN_EMAIL, c.env.SESSION_SECRET);
  const secure = isSecureRequest(c.req.url);
  c.header("Set-Cookie", buildSessionCookieHeader(sessionToken, secure));

  return c.json({ email: c.env.ADMIN_EMAIL });
});

app.post("/api/auth/logout", (c) => {
  const secure = isSecureRequest(c.req.url);
  c.header("Set-Cookie", buildSessionCookieHeader("", secure, 0));
  return c.json({ ok: true });
});

// Middleware de proteção das rotas administrativas
app.use("/api/admin/*", async (c, next) => {
  if (!c.get("adminEmail")) {
    return c.json({ error: "Não autenticado como administrador" }, 401);
  }
  await next();
});

app.get("/api/admin/events", async (c) => {
  const events = await listAdminEvents(c.env.DB);
  return c.json({ events });
});

app.post("/api/admin/events", async (c) => {
  const body = await c.req.json<{
    title?: string;
    description?: string | null;
    participants?: Array<{ name?: string; pixKey?: string | null }>;
  }>();

  const title = body.title?.trim() ?? "";
  const description = body.description?.trim() || null;
  if (description && description.length > 250) {
    return c.json({ error: "Descrição do evento deve ter no máximo 250 caracteres" }, 400);
  }
  const rawParticipants = Array.isArray(body.participants) ? body.participants : [];
  const validParticipants = rawParticipants
    .map((p) => ({
      name: p.name?.trim() ?? "",
      pixKey: p.pixKey?.trim() || null,
    }))
    .filter((p) => p.name.length > 0);

  if (!title || validParticipants.length === 0) {
    return c.json({ error: "Título e ao menos um participante são obrigatórios" }, 400);
  }

  const seenNames = new Set<string>();
  for (const participant of validParticipants) {
    const normalized = normalizeParticipantName(participant.name);
    if (seenNames.has(normalized)) {
      return c.json(
        { error: `Não é permitido cadastrar participantes com nomes iguais ("${participant.name}")` },
        400,
      );
    }
    seenNames.add(normalized);
  }

  const eventId = generateHighEntropyId();
  const createdAt = new Date().toISOString();

  const statements: D1PreparedStatement[] = [
    c.env.DB.prepare(
      "INSERT INTO events (id, title, description, status, created_at) VALUES (?, ?, ?, 'open', ?)",
    ).bind(eventId, title, description, createdAt),
    ...validParticipants.map((p) =>
      c.env.DB.prepare("INSERT INTO participants (id, event_id, name, pix_key) VALUES (?, ?, ?, ?)")
        .bind(generateShortId(), eventId, p.name, p.pixKey),
    ),
  ];

  await c.env.DB.batch(statements);
  const detail = await getEventDetail(c.env.DB, eventId);
  return c.json({ event: detail }, 201);
});

app.patch("/api/admin/events/:eventId", async (c) => {
  const eventId = c.req.param("eventId");
  const body = await c.req.json<{ title?: string; description?: string | null }>();

  const title = body.title?.trim() ?? "";
  if (!title) {
    return c.json({ error: "Título do evento é obrigatório" }, 400);
  }

  const description = body.description?.trim() || null;
  if (description && description.length > 250) {
    return c.json({ error: "Descrição do evento deve ter no máximo 250 caracteres" }, 400);
  }

  const res = await c.env.DB.prepare("UPDATE events SET title = ?, description = ? WHERE id = ?")
    .bind(title, description, eventId)
    .run();

  if (res.meta.changes === 0) {
    return c.json({ error: "Evento não encontrado" }, 404);
  }

  return c.json({ event: { id: eventId, title, description } });
});

app.patch("/api/admin/events/:eventId/status", async (c) => {
  const eventId = c.req.param("eventId");
  const body = await c.req.json<{ status?: EventStatus }>();

  if (body.status !== "open" && body.status !== "closed") {
    return c.json({ error: "Status inválido" }, 400);
  }

  const res = await c.env.DB.prepare("UPDATE events SET status = ? WHERE id = ?")
    .bind(body.status, eventId)
    .run();

  if (res.meta.changes === 0) {
    return c.json({ error: "Evento não encontrado" }, 404);
  }

  return c.json({ id: eventId, status: body.status });
});

app.patch("/api/admin/events/:eventId/settlement-mode", async (c) => {
  const eventId = c.req.param("eventId");
  const body = await c.req.json<{
    settlementMode?: SettlementMode;
    centralParticipantId?: string | null;
  }>();

  if (body.settlementMode !== "minimized" && body.settlementMode !== "centralized") {
    return c.json({ error: "Modo de divisão inválido" }, 400);
  }

  const event = await c.env.DB.prepare("SELECT id, status FROM events WHERE id = ?")
    .bind(eventId)
    .first<{ id: string; status: EventStatus }>();
  if (!event) {
    return c.json({ error: "Evento não encontrado" }, 404);
  }
  if (event.status === "closed") {
    return c.json({ error: "Reabra o evento para alterar o modo de divisão." }, 403);
  }

  let centralParticipantId: string | null = null;
  if (body.settlementMode === "centralized") {
    const candidateId = body.centralParticipantId?.trim() || "";
    if (!candidateId) {
      return c.json(
        { error: "Selecione a pessoa central para a divisão centralizada." },
        400,
      );
    }
    const participant = await c.env.DB.prepare(
      "SELECT id FROM participants WHERE id = ? AND event_id = ?",
    )
      .bind(candidateId, eventId)
      .first<{ id: string }>();
    if (!participant) {
      return c.json({ error: "Participante central não encontrado neste evento." }, 400);
    }
    centralParticipantId = candidateId;
  }

  const res = await c.env.DB.prepare(
    "UPDATE events SET settlement_mode = ?, central_participant_id = ? WHERE id = ?",
  )
    .bind(body.settlementMode, centralParticipantId, eventId)
    .run();

  if (res.meta.changes === 0) {
    return c.json({ error: "Evento não encontrado" }, 404);
  }

  const updated = await getEventDetail(c.env.DB, eventId);
  return c.json({ event: updated });
});

app.delete("/api/admin/events/:eventId", async (c) => {
  const eventId = c.req.param("eventId");
  const res = await c.env.DB.prepare("DELETE FROM events WHERE id = ?").bind(eventId).run();

  if (res.meta.changes === 0) {
    return c.json({ error: "Evento não encontrado" }, 404);
  }
  return c.json({ ok: true });
});

type CreateParticipantResult =
  | { status: 201; participant: { id: string; eventId: string; name: string; pixKey: string | null } }
  | { status: 409; error: string };

async function createEventParticipant(
  db: D1Database,
  eventId: string,
  name: string,
  pixKey: string | null,
): Promise<CreateParticipantResult> {
  const { results: currentParticipants } = await db
    .prepare("SELECT id, name FROM participants WHERE event_id = ?")
    .bind(eventId)
    .all<{ id: string; name: string }>();

  const normalizedName = normalizeParticipantName(name);
  if (currentParticipants.some((p) => normalizeParticipantName(p.name) === normalizedName)) {
    return { status: 409, error: `Já existe um participante chamado "${name}" neste evento` };
  }

  const id = generateShortId();
  await db.batch([
    db
      .prepare("INSERT INTO participants (id, event_id, name, pix_key) VALUES (?, ?, ?, ?)")
      .bind(id, eventId, name, pixKey),
    db
      .prepare(
        `INSERT OR IGNORE INTO expense_participants (expense_id, participant_id)
       SELECT id, ? FROM expenses WHERE event_id = ? AND split_all = 1`,
      )
      .bind(id, eventId),
  ]);

  return { status: 201, participant: { id, eventId, name, pixKey } };
}

app.post("/api/admin/events/:eventId/participants", async (c) => {
  const eventId = c.req.param("eventId");
  const body = await c.req.json<{ name?: string; pixKey?: string | null }>();
  const name = body.name?.trim() ?? "";
  const pixKey = body.pixKey?.trim() || null;

  if (!name) {
    return c.json({ error: "Nome do participante é obrigatório" }, 400);
  }

  const event = await c.env.DB.prepare("SELECT id FROM events WHERE id = ?").bind(eventId).first();
  if (!event) {
    return c.json({ error: "Evento não encontrado" }, 404);
  }

  const result = await createEventParticipant(c.env.DB, eventId, name, pixKey);
  if (result.status === 409) {
    return c.json({ error: result.error }, 409);
  }

  return c.json({ participant: result.participant }, 201);
});

app.post("/api/events/:eventId/participants", async (c) => {
  const eventId = c.req.param("eventId");
  const body = await c.req.json<{ name?: string; pixKey?: string | null }>();
  const name = body.name?.trim() ?? "";
  const pixKey = body.pixKey?.trim() || null;

  if (!name) {
    return c.json({ error: "Nome do participante é obrigatório" }, 400);
  }

  const event = await c.env.DB.prepare("SELECT id, status FROM events WHERE id = ?")
    .bind(eventId)
    .first<{ id: string; status: EventStatus }>();
  if (!event) {
    return c.json({ error: "Evento não encontrado" }, 404);
  }
  if (event.status === "closed") {
    return c.json({ error: "Evento encerrado pelo administrador" }, 403);
  }

  const result = await createEventParticipant(c.env.DB, eventId, name, pixKey);
  if (result.status === 409) {
    return c.json({ error: result.error }, 409);
  }

  return c.json({ participant: result.participant }, 201);
});

app.patch("/api/events/:eventId/participants/:participantId/pix", async (c) => {
  const eventId = c.req.param("eventId");
  const participantId = c.req.param("participantId");
  const adminEmail = c.get("adminEmail");
  const actorParticipantId = c.req.header("X-Participant-Id")?.trim() || null;

  if (!adminEmail && (!actorParticipantId || actorParticipantId !== participantId)) {
    return c.json({ error: "Você só pode cadastrar a sua própria chave Pix." }, 403);
  }

  let body: { pixKey?: string | null };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Corpo JSON inválido" }, 400);
  }

  const nextPixKey = body.pixKey?.trim() || null;
  if (!adminEmail && !nextPixKey) {
    return c.json({ error: "Informe uma chave Pix válida." }, 400);
  }

  const existing = await c.env.DB.prepare(
    "SELECT id, name, pix_key FROM participants WHERE id = ? AND event_id = ?",
  )
    .bind(participantId, eventId)
    .first<{ id: string; name: string; pix_key: string | null }>();

  if (!existing) {
    return c.json({ error: "Participante não encontrado" }, 404);
  }

  if (!adminEmail && existing.pix_key) {
    return c.json(
      { error: "Chave Pix já cadastrada. Apenas o administrador pode alterá-la." },
      403,
    );
  }

  await c.env.DB.prepare(
    "UPDATE participants SET pix_key = ?, pix_key_error = 0 WHERE id = ? AND event_id = ?",
  )
    .bind(nextPixKey, participantId, eventId)
    .run();

  return c.json({
    participant: {
      id: participantId,
      eventId,
      name: existing.name,
      pixKey: nextPixKey,
      pixKeyError: false,
    },
  });
});

app.patch("/api/events/:eventId/participants/:participantId/pix-error", async (c) => {
  const eventId = c.req.param("eventId");
  const participantId = c.req.param("participantId");
  const adminEmail = c.get("adminEmail");
  const actorParticipantId = c.req.header("X-Participant-Id")?.trim() || null;

  if (!adminEmail && (!actorParticipantId || actorParticipantId !== participantId)) {
    return c.json({ error: "Você só pode sinalizar erro na sua própria chave Pix." }, 403);
  }

  let body: { hasError?: boolean };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Corpo JSON inválido" }, 400);
  }

  const existing = await c.env.DB.prepare(
    "SELECT id, name, pix_key, pix_key_error FROM participants WHERE id = ? AND event_id = ?",
  )
    .bind(participantId, eventId)
    .first<{ id: string; name: string; pix_key: string | null; pix_key_error: number }>();

  if (!existing) {
    return c.json({ error: "Participante não encontrado" }, 404);
  }

  const nextHasError = body.hasError !== undefined ? Boolean(body.hasError) : true;
  if (nextHasError && !existing.pix_key) {
    return c.json({ error: "Não há chave Pix cadastrada para sinalizar erro." }, 400);
  }

  await c.env.DB.prepare(
    "UPDATE participants SET pix_key_error = ? WHERE id = ? AND event_id = ?",
  )
    .bind(nextHasError ? 1 : 0, participantId, eventId)
    .run();

  return c.json({
    participant: {
      id: participantId,
      eventId,
      name: existing.name,
      pixKey: existing.pix_key,
      pixKeyError: nextHasError,
    },
  });
});

app.patch("/api/admin/events/:eventId/participants/:participantId", async (c) => {
  const eventId = c.req.param("eventId");
  const participantId = c.req.param("participantId");
  const body = await c.req.json<{ name?: string; pixKey?: string | null; pixKeyError?: boolean }>();

  const existing = await c.env.DB.prepare(
    "SELECT id, name, pix_key, pix_key_error FROM participants WHERE id = ? AND event_id = ?",
  )
    .bind(participantId, eventId)
    .first<{ id: string; name: string; pix_key: string | null; pix_key_error: number }>();

  if (!existing) {
    return c.json({ error: "Participante não encontrado" }, 404);
  }

  const nextName = body.name !== undefined ? body.name.trim() : existing.name;
  if (!nextName) {
    return c.json({ error: "Nome não pode ficar vazio" }, 400);
  }

  const { results: currentParticipants } = await c.env.DB.prepare(
    "SELECT id, name FROM participants WHERE event_id = ?",
  )
    .bind(eventId)
    .all<{ id: string; name: string }>();

  const normalizedNext = normalizeParticipantName(nextName);
  if (
    currentParticipants.some(
      (p) => p.id !== participantId && normalizeParticipantName(p.name) === normalizedNext,
    )
  ) {
    return c.json({ error: `Já existe um participante chamado "${nextName}" neste evento` }, 409);
  }

  const nextPixKey = body.pixKey !== undefined ? body.pixKey?.trim() || null : existing.pix_key;
  const nextPixKeyError =
    body.pixKeyError !== undefined
      ? body.pixKeyError
        ? 1
        : 0
      : body.pixKey !== undefined
        ? 0
        : existing.pix_key_error;

  await c.env.DB.prepare(
    "UPDATE participants SET name = ?, pix_key = ?, pix_key_error = ? WHERE id = ? AND event_id = ?",
  )
    .bind(nextName, nextPixKey, nextPixKeyError, participantId, eventId)
    .run();

  return c.json({
    participant: {
      id: participantId,
      eventId,
      name: nextName,
      pixKey: nextPixKey,
      pixKeyError: Boolean(nextPixKeyError),
    },
  });
});

app.delete("/api/admin/events/:eventId/participants/:participantId", async (c) => {
  const eventId = c.req.param("eventId");
  const participantId = c.req.param("participantId");

  const existing = await c.env.DB.prepare(
    "SELECT id FROM participants WHERE id = ? AND event_id = ?",
  )
    .bind(participantId, eventId)
    .first();

  if (!existing) {
    return c.json({ error: "Participante não encontrado" }, 404);
  }

  await c.env.DB.batch([
    c.env.DB.prepare(
      "UPDATE events SET settlement_mode = 'minimized', central_participant_id = NULL WHERE id = ? AND central_participant_id = ?",
    ).bind(eventId, participantId),
    c.env.DB.prepare(
      "DELETE FROM settlement_payments WHERE event_id = ? AND (from_id = ? OR to_id = ?)",
    ).bind(eventId, participantId, participantId),
    c.env.DB.prepare("DELETE FROM expenses WHERE event_id = ? AND paid_by_id = ?").bind(
      eventId,
      participantId,
    ),
    c.env.DB.prepare("DELETE FROM expense_participants WHERE participant_id = ?").bind(participantId),
    c.env.DB.prepare(
      "DELETE FROM expenses WHERE event_id = ? AND NOT EXISTS (SELECT 1 FROM expense_participants ep WHERE ep.expense_id = expenses.id)",
    ).bind(eventId),
    c.env.DB.prepare("DELETE FROM participants WHERE id = ? AND event_id = ?").bind(
      participantId,
      eventId,
    ),
  ]);

  return c.json({ ok: true });
});

// Rotas públicas do evento (acessadas pelo link longo)
app.post("/api/events/lookup", async (c) => {
  const body = await c.req.json<{ eventIds?: unknown }>().catch(() => ({ eventIds: [] }));
  const rawIds = Array.isArray(body.eventIds)
    ? body.eventIds.filter((id): id is string => typeof id === "string")
    : [];
  const events = await listEventsByIds(c.env.DB, rawIds);
  return c.json({ events });
});

app.get("/api/events/:eventId", async (c) => {
  const eventId = c.req.param("eventId");
  const detail = await getEventDetail(c.env.DB, eventId);
  if (!detail) {
    return c.json({ error: "Evento não encontrado" }, 404);
  }
  return c.json({ event: detail });
});

app.post("/api/events/:eventId/expenses", async (c) => {
  const eventId = c.req.param("eventId");
  const isAdmin = Boolean(c.get("adminEmail"));
  const actorParticipantId = c.req.header("X-Participant-Id")?.trim() || null;

  const event = await c.env.DB.prepare("SELECT id, status FROM events WHERE id = ?")
    .bind(eventId)
    .first<{ id: string; status: EventStatus }>();

  if (!event) {
    return c.json({ error: "Evento não encontrado" }, 404);
  }

  if (!isAdmin && event.status === "closed") {
    return c.json({ error: "Evento encerrado pelo administrador" }, 403);
  }

  const body = await c.req.json<{
    description?: string;
    amountCents?: number;
    paidById?: string;
    splitAmongIds?: string[];
  }>();

  const description = body.description?.trim() ?? "";
  const amountCents = Number(body.amountCents);
  const paidById = body.paidById?.trim() ?? "";
  const splitAmongIds = Array.isArray(body.splitAmongIds)
    ? Array.from(new Set(body.splitAmongIds.map((id) => id.trim()).filter(Boolean)))
    : [];

  if (!description || !Number.isInteger(amountCents) || amountCents <= 0 || !paidById || splitAmongIds.length === 0) {
    return c.json({ error: "Descrição, valor positivo em centavos, pagador e rateio são obrigatórios" }, 400);
  }

  if (!isAdmin) {
    if (!actorParticipantId) {
      return c.json({ error: "Selecione seu nome no evento antes de lançar despesas" }, 403);
    }
    if (actorParticipantId !== paidById) {
      return c.json({ error: "Participantes só podem cadastrar despesas em seu próprio nome" }, 403);
    }
  }

  const { results: validParticipantRows } = await c.env.DB.prepare(
    "SELECT id FROM participants WHERE event_id = ?",
  )
    .bind(eventId)
    .all<{ id: string }>();

  const validSet = new Set(validParticipantRows.map((p) => p.id));
  if (!validSet.has(paidById) || splitAmongIds.some((id) => !validSet.has(id))) {
    return c.json({ error: "Pagador ou participantes inválidos para este evento" }, 400);
  }

  const expenseId = generateShortId();
  const createdAt = new Date().toISOString();
  const splitAll = splitAmongIds.length === validSet.size ? 1 : 0;

  await c.env.DB.batch([
    c.env.DB.prepare(
      "INSERT INTO expenses (id, event_id, paid_by_id, description, amount_cents, created_at, split_all) VALUES (?, ?, ?, ?, ?, ?, ?)",
    ).bind(expenseId, eventId, paidById, description, amountCents, createdAt, splitAll),
    ...splitAmongIds.map((pid) =>
      c.env.DB.prepare("INSERT INTO expense_participants (expense_id, participant_id) VALUES (?, ?)")
        .bind(expenseId, pid),
    ),
  ]);

  const detail = await getEventDetail(c.env.DB, eventId);
  return c.json({ event: detail }, 201);
});

app.put("/api/events/:eventId/expenses/:expenseId", async (c) => {
  const eventId = c.req.param("eventId");
  const expenseId = c.req.param("expenseId");
  const isAdmin = Boolean(c.get("adminEmail"));
  const actorParticipantId = c.req.header("X-Participant-Id")?.trim() || null;

  const event = await c.env.DB.prepare("SELECT id, status FROM events WHERE id = ?")
    .bind(eventId)
    .first<{ id: string; status: EventStatus }>();

  if (!event) {
    return c.json({ error: "Evento não encontrado" }, 404);
  }

  const existingExpense = await c.env.DB.prepare(
    "SELECT id, paid_by_id FROM expenses WHERE id = ? AND event_id = ?",
  )
    .bind(expenseId, eventId)
    .first<{ id: string; paid_by_id: string }>();

  if (!existingExpense) {
    return c.json({ error: "Despesa não encontrada" }, 404);
  }

  if (!isAdmin) {
    if (event.status === "closed") {
      return c.json({ error: "Evento encerrado pelo administrador" }, 403);
    }
    if (!actorParticipantId || actorParticipantId !== existingExpense.paid_by_id) {
      return c.json({ error: "Você só pode editar suas próprias despesas" }, 403);
    }
  }

  const body = await c.req.json<{
    description?: string;
    amountCents?: number;
    paidById?: string;
    splitAmongIds?: string[];
  }>();

  const description = body.description?.trim() ?? "";
  const amountCents = Number(body.amountCents);
  const paidById = isAdmin && body.paidById ? body.paidById.trim() : existingExpense.paid_by_id;
  const splitAmongIds = Array.isArray(body.splitAmongIds)
    ? Array.from(new Set(body.splitAmongIds.map((id) => id.trim()).filter(Boolean)))
    : [];

  if (!description || !Number.isInteger(amountCents) || amountCents <= 0 || splitAmongIds.length === 0) {
    return c.json({ error: "Descrição, valor positivo em centavos e rateio são obrigatórios" }, 400);
  }

  const { results: validParticipantRows } = await c.env.DB.prepare(
    "SELECT id FROM participants WHERE event_id = ?",
  )
    .bind(eventId)
    .all<{ id: string }>();

  const validSet = new Set(validParticipantRows.map((p) => p.id));
  if (!validSet.has(paidById) || splitAmongIds.some((id) => !validSet.has(id))) {
    return c.json({ error: "Pagador ou participantes inválidos para este evento" }, 400);
  }

  const splitAll = splitAmongIds.length === validSet.size ? 1 : 0;

  await c.env.DB.batch([
    c.env.DB.prepare(
      "UPDATE expenses SET description = ?, amount_cents = ?, paid_by_id = ?, split_all = ? WHERE id = ? AND event_id = ?",
    ).bind(description, amountCents, paidById, splitAll, expenseId, eventId),
    c.env.DB.prepare("DELETE FROM expense_participants WHERE expense_id = ?").bind(expenseId),
    ...splitAmongIds.map((pid) =>
      c.env.DB.prepare("INSERT INTO expense_participants (expense_id, participant_id) VALUES (?, ?)")
        .bind(expenseId, pid),
    ),
  ]);

  const detail = await getEventDetail(c.env.DB, eventId);
  return c.json({ event: detail });
});

app.delete("/api/events/:eventId/expenses/:expenseId", async (c) => {
  const eventId = c.req.param("eventId");
  const expenseId = c.req.param("expenseId");
  const isAdmin = Boolean(c.get("adminEmail"));
  const actorParticipantId = c.req.header("X-Participant-Id")?.trim() || null;

  const event = await c.env.DB.prepare("SELECT id, status FROM events WHERE id = ?")
    .bind(eventId)
    .first<{ id: string; status: EventStatus }>();

  if (!event) {
    return c.json({ error: "Evento não encontrado" }, 404);
  }

  const existingExpense = await c.env.DB.prepare(
    "SELECT id, paid_by_id FROM expenses WHERE id = ? AND event_id = ?",
  )
    .bind(expenseId, eventId)
    .first<{ id: string; paid_by_id: string }>();

  if (!existingExpense) {
    return c.json({ error: "Despesa não encontrada" }, 404);
  }

  if (!isAdmin) {
    if (event.status === "closed") {
      return c.json({ error: "Evento encerrado pelo administrador" }, 403);
    }
    if (!actorParticipantId || actorParticipantId !== existingExpense.paid_by_id) {
      return c.json({ error: "Você só pode apagar suas próprias despesas" }, 403);
    }
  }

  await c.env.DB.prepare("DELETE FROM expenses WHERE id = ? AND event_id = ?")
    .bind(expenseId, eventId)
    .run();

  const detail = await getEventDetail(c.env.DB, eventId);
  return c.json({ event: detail });
});

function canActorToggleTransfer(
  isAdmin: boolean,
  actorParticipantId: string | null,
  fromId: string,
  toId: string,
): { allowed: true } | { allowed: false; error: string } {
  if (isAdmin) return { allowed: true };
  if (!actorParticipantId) {
    return { allowed: false, error: "Selecione seu nome no evento antes de marcar pagamentos" };
  }
  if (actorParticipantId !== fromId && actorParticipantId !== toId) {
    return { allowed: false, error: "Você só pode marcar pagamentos referentes a você" };
  }
  return { allowed: true };
}

app.put("/api/events/:eventId/settlements/paid", async (c) => {
  const eventId = c.req.param("eventId");
  const isAdmin = Boolean(c.get("adminEmail"));
  const actorParticipantId = c.req.header("X-Participant-Id")?.trim() || null;
  const body = await c.req.json<{ fromId?: string; toId?: string; amountCents?: number }>();
  const fromId = body.fromId?.trim() ?? "";
  const toId = body.toId?.trim() ?? "";
  const amountCents = Number(body.amountCents);

  if (!fromId || !toId || !Number.isInteger(amountCents) || amountCents <= 0) {
    return c.json({ error: "Dados de transferência inválidos" }, 400);
  }

  const authCheck = canActorToggleTransfer(isAdmin, actorParticipantId, fromId, toId);
  if (!authCheck.allowed) {
    return c.json({ error: authCheck.error }, 403);
  }

  const paidAt = new Date().toISOString();
  await c.env.DB.prepare(
    `INSERT OR IGNORE INTO settlement_payments (id, event_id, from_id, to_id, amount_cents, paid_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  )
    .bind(generateShortId(), eventId, fromId, toId, amountCents, paidAt)
    .run();

  const detail = await getEventDetail(c.env.DB, eventId);
  if (!detail) {
    return c.json({ error: "Evento não encontrado" }, 404);
  }
  return c.json({ event: detail });
});

app.delete("/api/events/:eventId/settlements/paid", async (c) => {
  const eventId = c.req.param("eventId");
  const isAdmin = Boolean(c.get("adminEmail"));
  const actorParticipantId = c.req.header("X-Participant-Id")?.trim() || null;
  const body = await c.req.json<{ fromId?: string; toId?: string; amountCents?: number }>();
  const fromId = body.fromId?.trim() ?? "";
  const toId = body.toId?.trim() ?? "";
  const amountCents = Number(body.amountCents);

  if (!fromId || !toId || !Number.isInteger(amountCents) || amountCents <= 0) {
    return c.json({ error: "Dados de transferência inválidos" }, 400);
  }

  const authCheck = canActorToggleTransfer(isAdmin, actorParticipantId, fromId, toId);
  if (!authCheck.allowed) {
    return c.json({ error: authCheck.error }, 403);
  }

  await c.env.DB.prepare(
    "DELETE FROM settlement_payments WHERE event_id = ? AND from_id = ? AND to_id = ? AND amount_cents = ?",
  )
    .bind(eventId, fromId, toId, amountCents)
    .run();

  const detail = await getEventDetail(c.env.DB, eventId);
  if (!detail) {
    return c.json({ error: "Evento não encontrado" }, 404);
  }
  return c.json({ event: detail });
});

app.get("/e/:eventId", async (c) => {
  if (!c.env.ASSETS) {
    return c.json({ error: "Not found" }, 404);
  }

  const assetUrl = new URL("/index.html", c.req.url);
  const assetRes = await c.env.ASSETS.fetch(new Request(assetUrl.toString()));
  if (!assetRes.ok) {
    return assetRes;
  }

  const eventId = c.req.param("eventId");
  const event = await c.env.DB.prepare("SELECT title, description FROM events WHERE id = ?")
    .bind(eventId)
    .first<{ title: string; description: string | null }>();

  if (!event) {
    return assetRes;
  }

  const html = await assetRes.text();
  const updatedHtml = injectEventMetaTags(html, event, c.req.url);
  const headers = new Headers(assetRes.headers);
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  return new Response(updatedHtml, { status: 200, headers });
});

app.all("*", (c) => {
  if (c.env.ASSETS) {
    return c.env.ASSETS.fetch(c.req.raw);
  }
  return c.json({ error: "Not found" }, 404);
});

export default app;
