"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Eye, EyeOff, RotateCcw, X } from "lucide-react";
import { useTable } from "@/lib/hooks";
import type { Andamento, Cliente, EventoAgenda, Lancamento, Prazo, Processo } from "@/lib/types";
import { brl, dataBR, hojeISO } from "@/lib/format";
import { MESES_CURTOS } from "@/lib/metricas";
import { anoDaRetrospectiva, montarRetrospectiva, type Retrospectiva } from "@/lib/retrospectiva";

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

// Cada cartela tem um par de cores próprio, todos tirados da identidade do
// escritório (marinho e dourado) mais dois tons de apoio.
interface Tema {
  fundo: string;
  texto: string;
  apoio: string;
  destaque: string;
  anel: string;
  barra: string;
  cheio: string;
  linha: string;
}
const TEMAS: Record<"marinho" | "dourado" | "creme" | "verde" | "vinho", Tema> = {
  marinho: { fundo: "bg-[#0d1830]", texto: "text-[#fdf9ef]", apoio: "text-[#b9c3da]", destaque: "text-brand-300", anel: "border-brand-400/30", barra: "bg-white/25", cheio: "bg-brand-300", linha: "border-white/15" },
  dourado: { fundo: "bg-brand-400", texto: "text-[#1d1405]", apoio: "text-[#4a320b]", destaque: "text-[#0d1830]", anel: "border-[#0d1830]/20", barra: "bg-[#0d1830]/20", cheio: "bg-[#0d1830]", linha: "border-[#0d1830]/20" },
  creme: { fundo: "bg-brand-100", texto: "text-[#0d1830]", apoio: "text-[#5b4a2c]", destaque: "text-brand-800", anel: "border-brand-600/30", barra: "bg-brand-300", cheio: "bg-[#0d1830]", linha: "border-brand-700/20" },
  verde: { fundo: "bg-[#0c3b32]", texto: "text-[#eefaf3]", apoio: "text-[#a9d3c2]", destaque: "text-[#f2dda6]", anel: "border-[#f2dda6]/25", barra: "bg-white/20", cheio: "bg-[#f2dda6]", linha: "border-white/15" },
  vinho: { fundo: "bg-[#4a1524]", texto: "text-[#fdf0ee]", apoio: "text-[#e3b9b9]", destaque: "text-brand-300", anel: "border-brand-300/25", barra: "bg-white/20", cheio: "bg-brand-300", linha: "border-white/15" },
};

const reais = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const pct = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(Math.round(v))}%`;
const inteiro = (v: number) => String(Math.round(v));
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Número que sobe até o valor. O temporizador no fim garante o valor certo
 *  mesmo quando o navegador pausa a animação (aba em segundo plano). */
function Contador({ valor, formato }: { valor: number; formato: (v: number) => string }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setV(valor);
      return;
    }
    const duracao = 1100;
    const inicio = performance.now();
    let quadro = requestAnimationFrame(function passo(t) {
      const p = Math.min(1, Math.max(0, (t - inicio) / duracao));
      setV(valor * (1 - Math.pow(1 - p, 3)));
      if (p < 1) quadro = requestAnimationFrame(passo);
    });
    const fim = setTimeout(() => {
      cancelAnimationFrame(quadro);
      setV(valor);
    }, duracao + 100);
    return () => {
      cancelAnimationFrame(quadro);
      clearTimeout(fim);
    };
  }, [valor]);
  return (
    <>
      <span aria-hidden>{formato(v)}</span>
      <span className="sr-only">{formato(valor)}</span>
    </>
  );
}

const Titulo = ({ children }: { children: ReactNode }) => (
  <h2 className="max-w-3xl text-balance text-2xl font-bold leading-tight sm:text-4xl">{children}</h2>
);
const Enorme = ({ t, curto, children }: { t: Tema; curto?: boolean; children: ReactNode }) => (
  <p
    className={`my-4 ${curto ? "text-[clamp(6rem,30vw,12rem)]" : "text-[clamp(2.6rem,11.5vw,6.5rem)]"} font-black leading-none tracking-tight tabular-nums ${t.destaque}`}
  >
    {children}
  </p>
);
const Texto = ({ t, children }: { t: Tema; children: ReactNode }) => (
  <p className={`max-w-xl text-pretty text-base leading-relaxed sm:text-lg ${t.apoio}`}>{children}</p>
);

function Colunas({
  t,
  valores,
  rotulos,
  destaque,
  descricao,
}: {
  t: Tema;
  valores: number[];
  rotulos: string[];
  destaque: number;
  descricao: string;
}) {
  const max = Math.max(...valores, 1);
  return (
    <div className="my-6 flex h-40 max-w-2xl items-end gap-1.5 sm:h-52 sm:gap-2.5" role="img" aria-label={descricao}>
      {valores.map((v, i) => (
        <div key={rotulos[i]} className="flex h-full flex-1 flex-col gap-1.5 text-center">
          <div className="flex min-h-0 flex-1 items-end">
            <div
              className={`retro-coluna w-full rounded-t-md ${i === destaque ? t.cheio : t.barra}`}
              style={{ height: `${Math.max(2, (v / max) * 100)}%`, animationDelay: `${i * 45}ms` }}
            />
          </div>
          <span className={`text-[11px] sm:text-xs ${i === destaque ? "font-bold" : t.apoio}`}>{rotulos[i]}</span>
        </div>
      ))}
    </div>
  );
}

interface Cartela {
  id: string;
  tema: Tema;
  corpo: (t: Tema) => ReactNode;
}

function montarCartelas(r: Retrospectiva): Cartela[] {
  const ajustes = pendencias(r);
  const meses = r.porMes.slice(0, r.mesesDecorridos);
  const diaForte = r.porDiaSemana.indexOf(Math.max(...r.porDiaSemana));

  const c: (Cartela | false)[] = [
    {
      id: "capa",
      tema: TEMAS.marinho,
      corpo: (t) => (
        <>
          <Titulo>Dr. Gustavo, este foi o seu</Titulo>
          <p className={`my-3 text-[clamp(6rem,32vw,15rem)] font-black leading-[0.9] tracking-tighter ${t.destaque}`}>{r.ano}</p>
          <Texto t={t}>O ano do escritório, contado pelos lançamentos e casos que você registrou aqui.</Texto>
        </>
      ),
    },
    {
      id: "total",
      tema: TEMAS.dourado,
      corpo: (t) => (
        <>
          <Titulo>{r.anoFechado ? "No ano inteiro, entraram" : "Até hoje, entraram"}</Titulo>
          <Enorme t={t}>
            <Contador valor={r.total} formato={reais} />
          </Enorme>
          <Texto t={t}>
            Foram {plural(r.nRecebimentos, "recebimento", "recebimentos")}.
            {r.variacaoTotal !== null && (
              <>
                {" "}
                É <b>{pct(r.variacaoTotal)}</b> sobre {r.anoAnterior}, que fechou em {reais(r.totalAnterior)}.
              </>
            )}
          </Texto>
        </>
      ),
    },
    r.excepcional > 0 && {
      id: "excepcional",
      tema: TEMAS.creme,
      corpo: (t) => (
        <>
          <Titulo>{reais(r.excepcional)} vieram de um recebimento fora da curva. Sem ele, o ano foi de</Titulo>
          <Enorme t={t}>
            <Contador valor={r.totalSemExcepcional} formato={reais} />
          </Enorme>
          {r.variacaoSemExcepcional !== null && (
            <Texto t={t}>
              É <b>{pct(r.variacaoSemExcepcional)}</b> na comparação com {r.anoAnterior}.{" "}
              {r.variacaoSemExcepcional < 0
                ? "O caso grande salvou o ano, mas o movimento do dia a dia encolheu."
                : "O dia a dia cresceu mesmo sem o caso grande."}
            </Texto>
          )}
        </>
      ),
    },
    r.porMes[r.melhorMes] > 0 && {
      id: "mes",
      tema: TEMAS.verde,
      corpo: (t) => (
        <>
          <Titulo>
            Seu melhor mês foi <span className={t.destaque}>{MESES[r.melhorMes]}</span>, com {reais(r.porMes[r.melhorMes])}
          </Titulo>
          <Colunas
            t={t}
            valores={meses}
            rotulos={MESES_CURTOS.slice(0, meses.length)}
            destaque={r.melhorMes}
            descricao={meses.map((v, i) => `${MESES[i]}: ${reais(v)}`).join("; ")}
          />
          {r.excepcional > 0 && <Texto t={t}>Sem contar o recebimento de {reais(r.excepcional)}.</Texto>}
        </>
      ),
    },
    r.clientesPagantes > 0 && {
      id: "clientes",
      tema: TEMAS.marinho,
      corpo: (t) => (
        <>
          <Titulo>Clientes que confiaram em você e pagaram ao menos uma vez</Titulo>
          <Enorme t={t} curto>
            <Contador valor={r.clientesPagantes} formato={inteiro} />
          </Enorme>
          <Texto t={t}>
            O pagamento típico foi de <b>{reais(r.recebimentoTipico)}</b>.
            {r.maisConstante && (
              <>
                {" "}
                Quem mais apareceu foi <b>{r.maisConstante.nome}</b>, que pagou em {r.maisConstante.meses} meses diferentes.
              </>
            )}
          </Texto>
        </>
      ),
    },
    r.top.length >= 3 && {
      id: "top",
      tema: TEMAS.dourado,
      corpo: (t) => (
        <>
          <Titulo>Quem mais trouxe faturamento</Titulo>
          <ol className="mt-6 w-full max-w-2xl">
            {r.top.map((cli, i) => (
              <li
                key={cli.id || cli.nome}
                className={`retro-linha flex items-baseline gap-4 border-b py-3 ${t.linha}`}
                style={{ animationDelay: `${i * 90}ms` }}
              >
                <span className={`w-8 shrink-0 text-3xl font-black tabular-nums sm:text-4xl ${t.destaque}`}>{i + 1}</span>
                <span className="min-w-0 flex-1 text-base font-semibold sm:text-xl">{cli.nome}</span>
                <span className="shrink-0 text-sm font-bold tabular-nums sm:text-lg">{reais(cli.total)}</span>
              </li>
            ))}
          </ol>
        </>
      ),
    },
    r.nRecebimentos >= 20 && {
      id: "semana",
      tema: TEMAS.creme,
      corpo: (t) => (
        <>
          <Titulo>
            O dinheiro gosta de cair {diaForte === 0 || diaForte === 6 ? "no" : "na"}{" "}
            <span className={t.destaque}>{DIAS[diaForte]}</span>
          </Titulo>
          <Colunas
            t={t}
            valores={r.porDiaSemana}
            rotulos={DIAS.map((d) => d.slice(0, 3))}
            destaque={diaForte}
            descricao={r.porDiaSemana.map((v, i) => `${DIAS[i]}: ${v}`).join("; ")}
          />
          <Texto t={t}>
            Foram {r.porDiaSemana[diaForte]} dos {r.nRecebimentos} recebimentos.
            {r.diaRecorde && (
              <>
                {" "}
                O dia mais movimentado foi {dataBR(r.diaRecorde.data)}, com {r.diaRecorde.quantidade} de uma vez.
              </>
            )}
          </Texto>
        </>
      ),
    },
    r.casosAtivos > 0 && {
      id: "casos",
      tema: TEMAS.marinho,
      corpo: (t) => (
        <>
          <Titulo>Casos nas suas mãos agora</Titulo>
          <Enorme t={t} curto>
            <Contador valor={r.casosAtivos} formato={inteiro} />
          </Enorme>
          <ul className={`space-y-1 text-base sm:text-lg ${t.apoio}`}>
            {r.casosEncerrados > 0 && <li>{plural(r.casosEncerrados, "caso encerrado", "casos encerrados")}</li>}
            {r.audiencias > 0 && <li>{plural(r.audiencias, "audiência na agenda do ano", "audiências na agenda do ano")}</li>}
            {r.andamentosNoAno > 0 && (
              <li>{plural(r.andamentosNoAno, "andamento registrado no ano", "andamentos registrados no ano")}</li>
            )}
          </ul>
        </>
      ),
    },
    r.vitorias.length > 0 && {
      id: "vitorias",
      tema: TEMAS.verde,
      corpo: (t) => (
        <>
          <Titulo>
            {r.vitorias.length === 1 ? (
              "Uma vitória para lembrar"
            ) : (
              <>
                <span className={t.destaque}>{r.vitorias.length} vitórias</span> para lembrar
              </>
            )}
          </Titulo>
          <ul className="mt-5 w-full max-w-2xl">
            {r.vitorias.slice(0, 6).map((v, i) => (
              <li key={i} className={`retro-linha border-b py-2.5 ${t.linha}`} style={{ animationDelay: `${i * 90}ms` }}>
                <p className="text-sm font-semibold sm:text-lg">{v.texto}</p>
                <p className={`text-xs sm:text-sm ${t.apoio}`}>
                  {v.cliente}, {dataBR(v.data)}
                </p>
              </li>
            ))}
          </ul>
          {r.vitorias.length > 6 && <p className={`mt-3 text-sm ${t.apoio}`}>e mais {r.vitorias.length - 6}</p>}
        </>
      ),
    },
    r.perdoado + r.emAtraso > 0 && {
      id: "naoveio",
      tema: TEMAS.vinho,
      corpo: (t) => (
        <>
          <Titulo>Combinado que não virou dinheiro</Titulo>
          <Enorme t={t}>
            <Contador valor={r.perdoado + r.emAtraso} formato={reais} />
          </Enorme>
          <Texto t={t}>
            {r.perdoado > 0 && (
              <>
                <b>{reais(r.perdoado)}</b> você perdoou.{" "}
              </>
            )}
            {r.emAtraso > 0 && (
              <>
                <b>{reais(r.emAtraso)}</b> estão em atraso, com {plural(r.devedores, "cliente", "clientes")}, e ainda dá
                para cobrar.
              </>
            )}
          </Texto>
        </>
      ),
    },
    r.agendadoProximoAno > 0 && {
      id: "proximo",
      tema: TEMAS.dourado,
      corpo: (t) => (
        <>
          <Titulo>{r.proximoAno} já tem na agenda</Titulo>
          <Enorme t={t}>
            <Contador valor={r.agendadoProximoAno} formato={reais} />
          </Enorme>
          <Texto t={t}>em {plural(r.parcelasProximoAno, "parcela combinada", "parcelas combinadas")} para vencer no ano.</Texto>
        </>
      ),
    },
    ajustes.length > 0 && {
      id: "ajustes",
      tema: TEMAS.creme,
      corpo: (t) => (
        <>
          <Titulo>Para {r.proximoAno} ser mais leve</Titulo>
          <ul className="mt-5 w-full max-w-2xl">
            {ajustes.map((p, i) => (
              <li key={p.titulo} className={`retro-linha border-b ${t.linha}`} style={{ animationDelay: `${i * 90}ms` }}>
                <Link href={p.href} className="group flex items-center gap-3 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-bold group-hover:underline sm:text-lg">{p.titulo}</span>
                    <span className={`block text-sm ${t.apoio}`}>{p.texto}</span>
                  </span>
                  <ArrowRight size={18} className="shrink-0" />
                </Link>
              </li>
            ))}
          </ul>
        </>
      ),
    },
    { id: "resumo", tema: TEMAS.marinho, corpo: (t) => <Resumo r={r} t={t} /> },
  ];
  return c.filter((x): x is Cartela => !!x);
}

/** O que os próprios dados mostram que ficou por cuidar. No máximo quatro. */
function pendencias(r: Retrospectiva): { titulo: string; texto: string; href: string }[] {
  const p = r.pendencias;
  const lista: { titulo: string; texto: string; href: string }[] = [];
  if (p.prazosNoAno === 0)
    lista.push({
      titulo: "Colocar os prazos na agenda",
      texto: `Nenhum prazo de ${r.ano} foi anotado aqui, então o sistema não tem como avisar.`,
      href: "/agenda",
    });
  if (p.diasSemAndamento !== null && p.diasSemAndamento > 45)
    lista.push({
      titulo: "Atualizar os andamentos",
      texto: `O último é de ${dataBR(p.ultimoAndamento)}, há ${p.diasSemAndamento} dias. A busca nos tribunais fica em Configurações.`,
      href: "/configuracoes",
    });
  if (p.semNumero > 0)
    lista.push({
      titulo: "Completar o número dos processos",
      texto: `${plural(p.semNumero, "caso ativo está", "casos ativos estão")} sem número.`,
      href: "/processos",
    });
  if (p.devedoresSemTelefone > 0)
    lista.push({
      titulo: "Pegar o telefone de quem está devendo",
      texto: `${plural(p.devedoresSemTelefone, "cliente em atraso não tem", "clientes em atraso não têm")} telefone cadastrado.`,
      href: "/cobranca",
    });
  if (p.numerosRepetidos > 0)
    lista.push({
      titulo: "Juntar casos repetidos",
      texto: `${plural(p.numerosRepetidos, "ficha repete", "fichas repetem")} o número de outro caso ativo.`,
      href: "/processos",
    });
  return lista.slice(0, 4);
}

function Resumo({ r, t }: { r: Retrospectiva; t: Tema }) {
  // começa escondido: é a cartela com mais chance de ser mostrada a alguém
  const [valores, setValores] = useState(false);
  const oculto = "R$ •••••";
  const itens: [string, string][] = [
    ["Recebido", valores ? brl(r.total) : oculto],
    ["Melhor mês", MESES[r.melhorMes]],
    ["Clientes que pagaram", String(r.clientesPagantes)],
    ["Casos ativos", String(r.casosAtivos)],
    ["Vitórias registradas", String(r.vitorias.length)],
    [`Já na agenda de ${r.proximoAno}`, valores ? brl(r.agendadoProximoAno) : oculto],
  ];
  if (r.variacaoTotal !== null) itens.splice(1, 0, [`Comparado a ${r.anoAnterior}`, pct(r.variacaoTotal)]);
  return (
    <>
      <Titulo>{r.ano} em uma tela</Titulo>
      <dl className="mt-4 w-full max-w-xl">
        {itens.map(([k, v]) => (
          <div key={k} className={`flex items-baseline justify-between gap-4 border-b py-2.5 ${t.linha}`}>
            <dt className={`text-sm sm:text-base ${t.apoio}`}>{k}</dt>
            <dd className={`text-right text-lg font-bold tabular-nums sm:text-2xl ${t.destaque}`}>{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-5">
        <button
          onClick={() => setValores((x) => !x)}
          className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white/10 px-4 text-sm font-semibold transition hover:bg-white/20"
        >
          {valores ? <EyeOff size={16} /> : <Eye size={16} />} {valores ? "Esconder valores" : "Mostrar valores"}
        </button>
      </div>
      <p className={`mt-4 max-w-xl text-xs ${t.apoio}`}>
        Feito para uso interno. Antes de publicar, confira as regras de publicidade da OAB sobre valores e resultados.
      </p>
    </>
  );
}

export default function RetrospectivaPage() {
  const router = useRouter();
  const lanc = useTable<Lancamento>("lancamentos");
  const cli = useTable<Cliente>("clientes");
  const proc = useTable<Processo>("processos");
  const and = useTable<Andamento>("andamentos");
  const ev = useTable<EventoAgenda>("eventos_agenda");
  const pra = useTable<Prazo>("prazos");
  const tabelas = [lanc, cli, proc, and, ev, pra];
  // espera todas: com uma tabela pela metade, as cartelas mudariam de número e
  // de ordem no meio da leitura
  const carregando = tabelas.some((x) => x.loading);
  const erro = tabelas.some((x) => x.erro);

  const hoje = hojeISO();
  const ano = anoDaRetrospectiva(hoje);
  const r = useMemo(
    () =>
      montarRetrospectiva(
        {
          lancamentos: lanc.rows,
          clientes: cli.rows,
          processos: proc.rows,
          andamentos: and.rows,
          eventos: ev.rows,
          prazos: pra.rows,
        },
        ano,
        hoje
      ),
    [lanc.rows, cli.rows, proc.rows, and.rows, ev.rows, pra.rows, ano, hoje]
  );
  const cartelas = useMemo(() => montarCartelas(r), [r]);

  const [i, setI] = useState(0);
  const total = cartelas.length;
  const ir = useCallback((passo: number) => setI((x) => Math.min(total - 1, Math.max(0, x + passo))), [total]);
  const fechar = useCallback(() => router.push("/"), [router]);
  const rolagem = useRef<HTMLDivElement>(null);

  useEffect(() => {
    rolagem.current?.scrollTo(0, 0);
  }, [i]);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") ir(1);
      else if (e.key === "ArrowLeft") ir(-1);
      else if (e.key === "Escape") fechar();
    };
    window.addEventListener("keydown", tecla);
    // a página de trás não rola enquanto a retrospectiva está aberta
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", tecla);
      document.body.style.overflow = antes;
    };
  }, [ir, fechar]);

  if (carregando || erro || r.nRecebimentos === 0) {
    return (
      <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-[#0d1830] p-6 text-center text-[#fdf9ef]">
        <p className="max-w-md text-lg font-semibold">
          {carregando
            ? "Juntando o seu ano…"
            : erro
              ? "Não consegui carregar os dados do ano. Confira a conexão e abra de novo."
              : `Ainda não há recebimentos de ${ano} para montar a retrospectiva.`}
        </p>
        {!carregando && (
          <Link href="/" className="rounded-full bg-white/10 px-5 py-2.5 text-sm font-semibold hover:bg-white/20">
            Voltar ao início
          </Link>
        )}
      </div>
    );
  }

  const n = Math.min(i, total - 1);
  const atual = cartelas[n];
  const t = atual.tema;
  const ultima = n === total - 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Retrospectiva ${ano}`}
      className={`fixed inset-0 z-50 flex flex-col overflow-hidden transition-colors duration-500 ${t.fundo} ${t.texto}`}
    >
      {/* os anéis do selo do escritório, que mudam de lugar a cada cartela */}
      <div
        aria-hidden
        className="retro-aneis pointer-events-none absolute left-1/2 top-1/2 h-[130vmax] w-[130vmax]"
        style={{ transform: `translate(-50%, -50%) rotate(${n * 47}deg)` }}
      >
        {[46, 36, 26].map((s) => (
          <span
            key={s}
            className={`absolute rounded-full border-2 transition-colors duration-500 ${t.anel}`}
            style={{ width: `${s}%`, height: `${s}%`, right: `${20 - s / 2}%`, top: `${38 - s / 2}%` }}
          />
        ))}
      </div>

      <header className="relative z-10 px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)] sm:px-8">
        <div
          className="flex gap-1"
          role="progressbar"
          aria-label="Cartela atual"
          aria-valuemin={1}
          aria-valuemax={total}
          aria-valuenow={n + 1}
        >
          {cartelas.map((c, k) => (
            <span key={c.id} className={`h-1 flex-1 rounded-full transition-colors ${k <= n ? t.cheio : t.barra}`} />
          ))}
        </div>
        <div className="flex items-center justify-between pt-1">
          <span className={`text-xs font-semibold ${t.apoio}`}>Retrospectiva {ano}</span>
          <button
            onClick={fechar}
            aria-label="Fechar retrospectiva"
            className="-mr-2 inline-flex h-11 w-11 items-center justify-center rounded-full transition hover:bg-black/10"
          >
            <X size={22} />
          </button>
        </div>
      </header>

      {/* tocar na tela avança; no terço esquerdo, volta */}
      <div
        ref={rolagem}
        className="relative z-10 flex-1 cursor-pointer overflow-y-auto"
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("a,button")) return;
          ir(e.clientX < window.innerWidth / 3 ? -1 : 1);
        }}
      >
        <div
          key={atual.id}
          className="retro-entra mx-auto flex min-h-full max-w-4xl flex-col justify-center px-6 py-6 sm:px-10"
          aria-live="polite"
        >
          {atual.corpo(t)}
        </div>
      </div>

      <footer className="relative z-10 flex items-center justify-between px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] pt-2 sm:px-8">
        <button
          onClick={() => ir(-1)}
          className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold transition hover:bg-black/10 ${
            n === 0 ? "invisible" : ""
          }`}
        >
          <ArrowLeft size={17} /> Voltar
        </button>
        <button
          onClick={() => (ultima ? setI(0) : ir(1))}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-5 text-sm font-bold ring-2 ring-inset ring-current transition hover:bg-black/10"
        >
          {ultima ? (
            <>
              <RotateCcw size={16} /> Ver de novo
            </>
          ) : (
            <>
              {n === 0 ? "Começar" : "Próximo"} <ArrowRight size={17} />
            </>
          )}
        </button>
      </footer>
    </div>
  );
}
