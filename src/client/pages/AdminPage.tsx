import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Check,
  Copy,
  ExternalLink,
  Lock,
  LockOpen,
  LogOut,
  Plus,
  Trash2,
  UserPlus,
} from "lucide-react";
import type { AdminEventListItem } from "../../shared/types";
import { api } from "../api";
import { GoogleSignInButton } from "../components/GoogleSignInButton";
import { formatCents, formatDateShort } from "../format";

interface DraftParticipant {
  name: string;
  pixKey: string;
}

export function AdminPage() {
  const [loading, setLoading] = useState(true);
  const [googleClientId, setGoogleClientId] = useState("");
  const [enableLoginBypass, setEnableLoginBypass] = useState(false);
  const [adminEmail, setAdminEmail] = useState<string | null>(null);
  const [events, setEvents] = useState<AdminEventListItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [draftParticipants, setDraftParticipants] = useState<DraftParticipant[]>([
    { name: "", pixKey: "" },
    { name: "", pixKey: "" },
  ]);
  const [creating, setCreating] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadSessionAndEvents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cfg, me] = await Promise.all([api.getConfig(), api.getMe()]);
      setGoogleClientId(cfg.googleClientId);
      setEnableLoginBypass(cfg.enableLoginBypass);
      if (me.authenticated && me.email) {
        setAdminEmail(me.email);
        const res = await api.listAdminEvents();
        setEvents(res.events);
      } else {
        setAdminEmail(null);
        setEvents([]);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSessionAndEvents();
  }, [loadSessionAndEvents]);

  async function handleGoogleCredential(idToken: string) {
    setError(null);
    try {
      const res = await api.loginGoogle(idToken);
      setAdminEmail(res.email);
      const evRes = await api.listAdminEvents();
      setEvents(evRes.events);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleDevBypassLogin() {
    setError(null);
    try {
      const res = await api.loginDevBypass();
      setAdminEmail(res.email);
      const evRes = await api.listAdminEvents();
      setEvents(evRes.events);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleLogout() {
    await api.logout();
    setAdminEmail(null);
    setEvents([]);
  }

  function addDraftParticipant() {
    setDraftParticipants((prev) => [...prev, { name: "", pixKey: "" }]);
  }

  function removeDraftParticipant(index: number) {
    setDraftParticipants((prev) => prev.filter((_, i) => i !== index));
  }

  function updateDraftParticipant(index: number, field: keyof DraftParticipant, value: string) {
    setDraftParticipants((prev) =>
      prev.map((item, i) => (i === index ? { ...item, [field]: value } : item)),
    );
  }

  async function handleCreateEvent(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const valid = draftParticipants
      .map((p) => ({ name: p.name.trim(), pixKey: p.pixKey.trim() || null }))
      .filter((p) => p.name.length > 0);

    if (!title.trim() || valid.length === 0) {
      setError("Informe o título do evento e pelo menos um participante.");
      return;
    }

    setCreating(true);
    try {
      await api.createEvent(title.trim(), valid);
      setTitle("");
      setDraftParticipants([
        { name: "", pixKey: "" },
        { name: "", pixKey: "" },
      ]);
      const evRes = await api.listAdminEvents();
      setEvents(evRes.events);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleStatus(ev: AdminEventListItem) {
    const nextStatus = ev.status === "open" ? "closed" : "open";
    try {
      await api.updateEventStatus(ev.id, nextStatus);
      setEvents((prev) => prev.map((x) => (x.id === ev.id ? { ...x, status: nextStatus } : x)));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleDeleteEvent(ev: AdminEventListItem) {
    if (!window.confirm(`Apagar o evento "${ev.title}" e todos os seus gastos?`)) return;
    try {
      await api.deleteEvent(ev.id);
      setEvents((prev) => prev.filter((x) => x.id !== ev.id));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function copyEventLink(eventId: string) {
    const url = `${window.location.origin}/e/${eventId}`;
    await navigator.clipboard.writeText(url);
    setCopiedId(eventId);
    window.setTimeout(() => setCopiedId((cur) => (cur === eventId ? null : cur)), 2000);
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">
        Carregando...
      </div>
    );
  }

  if (!adminEmail) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-xl font-bold text-slate-900">Raxide Admin</h1>
          <p className="mt-2 text-sm text-slate-600">
            Faça login com a conta Google autorizada para gerenciar seus eventos.
          </p>
          {error && (
            <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
              {error}
            </div>
          )}
          <div className="mt-6 space-y-3">
            <GoogleSignInButton clientId={googleClientId} onCredential={handleGoogleCredential} />
            {enableLoginBypass && (
              <button
                type="button"
                onClick={handleDevBypassLogin}
                className="w-full rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-medium text-amber-900 hover:bg-amber-100"
              >
                Entrar em modo Dev (Bypass Local)
              </button>
            )}
          </div>
          <Link to="/" className="mt-6 inline-block text-xs text-slate-500 hover:text-slate-700">
            Voltar ao início
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-8">
      <div className="mx-auto max-w-3xl space-y-8">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Painel do Raxide</h1>
            <p className="text-sm text-slate-500">Logado como {adminEmail}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            <LogOut className="h-4 w-4" />
            Sair
          </button>
        </header>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-lg font-semibold text-slate-900">Criar novo evento</h2>
          <form onSubmit={handleCreateEvent} className="mt-4 space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700">Nome do evento</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex: Churrasco de Sábado"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                required
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="block text-sm font-medium text-slate-700">
                  Participantes (chave Pix opcional)
                </label>
                <button
                  type="button"
                  onClick={addDraftParticipant}
                  className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Adicionar pessoa
                </button>
              </div>

              <div className="mt-2 space-y-2">
                {draftParticipants.map((p, idx) => (
                  <div key={idx} className="flex gap-2">
                    <input
                      type="text"
                      value={p.name}
                      onChange={(e) => updateDraftParticipant(idx, "name", e.target.value)}
                      placeholder={`Pessoa ${idx + 1}`}
                      className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={p.pixKey}
                      onChange={(e) => updateDraftParticipant(idx, "pixKey", e.target.value)}
                      placeholder="Chave Pix (opcional)"
                      className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                    />
                    {draftParticipants.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeDraftParticipant(idx)}
                        className="rounded-lg border border-slate-200 px-2.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        title="Remover"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {creating ? "Criando..." : "Criar evento"}
            </button>
          </form>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-slate-900">Eventos</h2>
          {events.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
              Nenhum evento criado ainda.
            </p>
          ) : (
            <div className="space-y-3">
              {events.map((ev) => (
                <div
                  key={ev.id}
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-semibold text-slate-900">{ev.title}</h3>
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                          ev.status === "open"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-200 text-slate-700"
                        }`}
                      >
                        {ev.status === "open" ? "Aberto" : "Encerrado"}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {formatDateShort(ev.createdAt)} · {ev.participantCount} pessoas ·{" "}
                      {ev.expenseCount} gastos · Total {formatCents(ev.totalSpentCents)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => copyEventLink(ev.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                    >
                      {copiedId === ev.id ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          Copiado!
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copiar link
                        </>
                      )}
                    </button>

                    <Link
                      to={`/e/${ev.id}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Abrir
                    </Link>

                    <button
                      type="button"
                      onClick={() => handleToggleStatus(ev)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      title={ev.status === "open" ? "Encerrar evento" : "Reabrir evento"}
                    >
                      {ev.status === "open" ? (
                        <>
                          <Lock className="h-3.5 w-3.5" />
                          Encerrar
                        </>
                      ) : (
                        <>
                          <LockOpen className="h-3.5 w-3.5" />
                          Reabrir
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteEvent(ev)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
                      title="Apagar evento"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
