import type {
  AdminEventListItem,
  EventDetail,
  EventStatus,
  Participant,
  SettlementMode,
} from "../shared/types";

class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(
  url: string,
  options: RequestInit & { participantId?: string | null } = {},
): Promise<T> {
  const { participantId, headers, ...rest } = options;
  const mergedHeaders = new Headers(headers);
  if (rest.body && !mergedHeaders.has("Content-Type")) {
    mergedHeaders.set("Content-Type", "application/json");
  }
  if (participantId) {
    mergedHeaders.set("X-Participant-Id", participantId);
  }

  const res = await fetch(url, {
    credentials: "include",
    ...rest,
    headers: mergedHeaders,
  });

  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new ApiError(data.error || `Erro HTTP ${res.status}`, res.status);
  }
  return data;
}

export const api = {
  getConfig: () => request<{ googleClientId: string; enableLoginBypass: boolean }>("/api/config"),

  getMe: () => request<{ authenticated: boolean; email: string | null }>("/api/auth/me"),

  loginGoogle: (idToken: string) =>
    request<{ email: string }>("/api/auth/google", {
      method: "POST",
      body: JSON.stringify({ idToken }),
    }),

  loginDevBypass: () =>
    request<{ email: string }>("/api/auth/dev-login", {
      method: "POST",
    }),

  logout: () => request<{ ok: boolean }>("/api/auth/logout", { method: "POST" }),

  listAdminEvents: () => request<{ events: AdminEventListItem[] }>("/api/admin/events"),

  createEvent: (
    title: string,
    participants: Array<{ name: string; pixKey?: string | null }>,
    description?: string | null,
  ) =>
    request<{ event: EventDetail }>("/api/admin/events", {
      method: "POST",
      body: JSON.stringify({ title, description: description?.trim() || null, participants }),
    }),

  updateEvent: (eventId: string, payload: { title: string; description?: string | null }) =>
    request<{ event: { id: string; title: string; description: string | null } }>(
      `/api/admin/events/${eventId}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          title: payload.title,
          description: payload.description?.trim() || null,
        }),
      },
    ),

  updateEventStatus: (eventId: string, status: EventStatus) =>
    request<{ id: string; status: EventStatus }>(`/api/admin/events/${eventId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),

  updateSettlementMode: (
    eventId: string,
    payload: { settlementMode: SettlementMode; centralParticipantId?: string | null },
  ) =>
    request<{ event: EventDetail }>(`/api/admin/events/${eventId}/settlement-mode`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteEvent: (eventId: string) =>
    request<{ ok: boolean }>(`/api/admin/events/${eventId}`, {
      method: "DELETE",
    }),

  addParticipant: (eventId: string, name: string, pixKey?: string | null) =>
    request<{ participant: Participant }>(`/api/admin/events/${eventId}/participants`, {
      method: "POST",
      body: JSON.stringify({ name, pixKey }),
    }),

  updateParticipant: (
    eventId: string,
    participantId: string,
    payload: { name?: string; pixKey?: string | null },
  ) =>
    request<{ participant: Participant }>(
      `/api/admin/events/${eventId}/participants/${participantId}`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      },
    ),

  deleteParticipant: (eventId: string, participantId: string) =>
    request<{ ok: boolean }>(`/api/admin/events/${eventId}/participants/${participantId}`, {
      method: "DELETE",
    }),

  lookupEvents: (eventIds: string[]) =>
    request<{ events: AdminEventListItem[] }>("/api/events/lookup", {
      method: "POST",
      body: JSON.stringify({ eventIds }),
    }),

  getEvent: (eventId: string) => request<{ event: EventDetail }>(`/api/events/${eventId}`),

  joinEvent: (eventId: string, name: string, pixKey?: string | null) =>
    request<{ participant: Participant }>(`/api/events/${eventId}/participants`, {
      method: "POST",
      body: JSON.stringify({ name, pixKey }),
    }),

  updateParticipantPix: (
    eventId: string,
    targetParticipantId: string,
    pixKey: string | null,
    actorParticipantId?: string | null,
  ) =>
    request<{ participant: Participant }>(
      `/api/events/${eventId}/participants/${targetParticipantId}/pix`,
      {
        method: "PATCH",
        body: JSON.stringify({ pixKey }),
        participantId: actorParticipantId,
      },
    ),

  setParticipantPixError: (
    eventId: string,
    targetParticipantId: string,
    hasError: boolean,
    actorParticipantId?: string | null,
  ) =>
    request<{ participant: Participant }>(
      `/api/events/${eventId}/participants/${targetParticipantId}/pix-error`,
      {
        method: "PATCH",
        body: JSON.stringify({ hasError }),
        participantId: actorParticipantId,
      },
    ),

  createExpense: (
    eventId: string,
    payload: {
      description: string;
      amountCents: number;
      paidById: string;
      splitAmongIds: string[];
    },
    participantId?: string | null,
  ) =>
    request<{ event: EventDetail }>(`/api/events/${eventId}/expenses`, {
      method: "POST",
      body: JSON.stringify(payload),
      participantId,
    }),

  updateExpense: (
    eventId: string,
    expenseId: string,
    payload: {
      description: string;
      amountCents: number;
      paidById?: string;
      splitAmongIds: string[];
    },
    participantId?: string | null,
  ) =>
    request<{ event: EventDetail }>(`/api/events/${eventId}/expenses/${expenseId}`, {
      method: "PUT",
      body: JSON.stringify(payload),
      participantId,
    }),

  deleteExpense: (eventId: string, expenseId: string, participantId?: string | null) =>
    request<{ event: EventDetail }>(`/api/events/${eventId}/expenses/${expenseId}`, {
      method: "DELETE",
      participantId,
    }),

  markTransferPaid: (
    eventId: string,
    payload: { fromId: string; toId: string; amountCents: number },
    participantId?: string | null,
  ) =>
    request<{ event: EventDetail }>(`/api/events/${eventId}/settlements/paid`, {
      method: "PUT",
      body: JSON.stringify(payload),
      participantId,
    }),

  unmarkTransferPaid: (
    eventId: string,
    payload: { fromId: string; toId: string; amountCents: number },
    participantId?: string | null,
  ) =>
    request<{ event: EventDetail }>(`/api/events/${eventId}/settlements/paid`, {
      method: "DELETE",
      body: JSON.stringify(payload),
      participantId,
    }),
};
