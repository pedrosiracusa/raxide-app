import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Receipt, Users } from "lucide-react";
import type { AdminEventListItem } from "../../shared/types";
import { api } from "../api";
import { EventList } from "../components/EventList";
import { getSavedEventIds, pruneMissingSavedEvents } from "../savedEvents";

const SLOGANS = [
  "Dividir para conquistar.",
  "Churrasco no balcão, Pix na mão.",
  "Do carvão à saideira, tudo dividido sem canseira.",
  "Quem bebeu água também entra no rateio? Aqui não.",
  "Amizade boa é amizade com Pix em dia.",
  "Menos matemática no guardanapo, mais picanha.",
  "Não é calote, é só esperar o fechamento.",
  "A conta fecha antes da ressaca chegar.",
  "Ninguém sai no prejuízo (nem quem levou o gelo).",
  "Fechamento rápido, amizade longa.",
  "Chega de 'depois eu te mando o Pix'.",
  "Dividindo os custos, multiplicando o rolê.",
];

export function HomePage() {
  const [slogan] = useState(() => SLOGANS[Math.floor(Math.random() * SLOGANS.length)]);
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
    <div className="flex min-h-screen flex-col bg-slate-50 px-4 py-10">
      <div className="mx-auto w-full max-w-xl flex-1 space-y-8">
        <header>
          <div className="inline-flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
              <Receipt className="h-5 w-5" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Raxide</h1>
          </div>
          <p className="mt-2.5 text-sm text-slate-600">{slogan}</p>
        </header>

        {!loadingEvents && events.length > 0 ? (
          <section className="space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
              Meus rachas
            </h2>
            <EventList events={events} isAdmin={false} />
          </section>
        ) : (
          !loadingEvents && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 text-center shadow-xs">
              <Users className="mx-auto mb-2 h-5 w-5 text-emerald-600" />
              <h2 className="text-sm font-semibold text-slate-900">Recebeu um link?</h2>
              <p className="mt-1 text-sm text-slate-600">
                Abra o link enviado pelo organizador, escolha seu nome e cadastre o que você pagou.
                Seus rachas aparecerão aqui automaticamente.
              </p>
            </div>
          )
        )}
      </div>

      <footer className="mt-12 text-center">
        <Link
          to="/admin"
          className="text-xs text-slate-400 transition hover:text-slate-600 hover:underline"
        >
          Área do administrador
        </Link>
      </footer>
    </div>
  );
}
