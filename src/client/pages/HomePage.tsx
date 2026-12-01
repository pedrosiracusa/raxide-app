import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Receipt, ShieldCheck, Users } from "lucide-react";
import type { AdminEventListItem } from "../../shared/types";
import { api } from "../api";
import { EventList } from "../components/EventList";
import { getSavedEventIds, pruneMissingSavedEvents } from "../savedEvents";

export function HomePage() {
  const [events, setEvents] = useState<AdminEventListItem[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function loadSavedEvents() {
      const ids = getSavedEventIds(localStorage);
      if (ids.length === 0) {
        setLoadingEvents(false);
        return;
      }

      try {
        const res = await api.lookupEvents(ids);
        if (cancelled) return;
        setEvents(res.events);
        pruneMissingSavedEvents(
          localStorage,
          res.events.map((e) => e.id),
        );
      } catch {
        // Mantém a tela inicial utilizável mesmo se a busca falhar
      } finally {
        if (!cancelled) setLoadingEvents(false);
      }
    }

    void loadSavedEvents();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="min-h-screen bg-gradient-to-b from-emerald-50 via-white to-slate-50 px-4 py-12">
      <div className="mx-auto max-w-2xl">
        <div className="text-center">
          <div className="mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-sm">
            <Receipt className="h-7 w-7" />
          </div>
          <h1 className="text-4xl font-bold tracking-tight text-slate-900">Raxide</h1>
          <p className="mt-3 text-base text-slate-600">
            Racha simples de churrasco, pizza e rolês com os amigos. Sem cadastro para quem
            participa, com fechamento automático e o menor número de Pix possível.
          </p>
        </div>

        {!loadingEvents && events.length > 0 && (
          <section className="mt-8 space-y-3">
            <h2 className="text-lg font-semibold text-slate-900">Meus rachas</h2>
            <EventList events={events} isAdmin={false} />
          </section>
        )}

        <div className="mt-8 grid gap-4 text-left sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <Users className="mb-2 h-5 w-5 text-emerald-600" />
            <h2 className="font-semibold text-slate-900">Recebeu um link?</h2>
            <p className="mt-1 text-sm text-slate-600">
              Abra o link enviado pelo organizador, escolha seu nome e cadastre apenas o que você
              pagou.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <ShieldCheck className="mb-2 h-5 w-5 text-emerald-600" />
            <h2 className="font-semibold text-slate-900">Vai organizar?</h2>
            <p className="mt-1 text-sm text-slate-600">
              Crie o evento, adicione a galera e compartilhe o link privado no grupo.
            </p>
          </div>
        </div>

        <div className="mt-10 text-center">
          <Link
            to="/admin"
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-3 text-sm font-medium text-white shadow-sm transition hover:bg-slate-800"
          >
            Área do Administrador
          </Link>
        </div>
      </div>
    </div>
  );
}
