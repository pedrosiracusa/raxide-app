import { Link } from "react-router-dom";
import { Receipt, ShieldCheck, Users } from "lucide-react";

export function HomePage() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-emerald-50 via-white to-slate-50 px-4 py-16">
      <div className="mx-auto max-w-xl text-center">
        <div className="mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-sm">
          <Receipt className="h-7 w-7" />
        </div>
        <h1 className="text-4xl font-bold tracking-tight text-slate-900">Raxide</h1>
        <p className="mt-3 text-base text-slate-600">
          Racha simples de churrasco, pizza e rolês com os amigos. Sem cadastro para quem participa,
          com fechamento automático e o menor número de Pix possível.
        </p>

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

        <div className="mt-10">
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
