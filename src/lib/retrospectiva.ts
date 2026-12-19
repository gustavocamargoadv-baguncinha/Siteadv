// Retrospectiva do ano — os números por trás da tela /retrospectiva.
//
// Mesma regra das métricas: tudo sai do que está lançado no sistema. O que não
// dá para afirmar com os dados não vira cartela.

import type { Andamento, Cliente, EventoAgenda, Lancamento, Prazo, Processo } from "./types";
import { diasAteISO, statusLancamento } from "./format";
import { faseCarteira, resumoAno, topClientes, variacao, type ClienteFaturamento } from "./metricas";

/** De qual ano é a retrospectiva: em janeiro e fevereiro ainda se olha para o
 *  ano que acabou de fechar. */
export function anoDaRetrospectiva(hojeISO: string): string {
  const ano = Number(hojeISO.slice(0, 4));
  return String(Number(hojeISO.slice(5, 7)) <= 2 ? ano - 1 : ano);
}

/** O convite na tela inicial só aparece na virada do ano. */
export function epocaDeRetrospectiva(hojeISO: string): boolean {
  const mes = hojeISO.slice(5, 7);
  return mes === "12" || mes === "01";
}

export interface Vitoria {
  data: string;
  cliente: string;
  texto: string;
}

// Vitória é reconhecida pelo texto do andamento. Na dúvida fica de fora: pedido
// feito, recurso negado ou "aguardando julgamento" não é resultado.
const GANHOU =
  /alvar[áa] de soltura|decis[ãa]o de liberdade|concedida a liberdade|liminar concedida|ordem concedida|absolvid|absolvi[çc][ãa]o|guarda (provis[óo]ria|definitiva) concedida|extin[çc][ãa]o da punibilidade|decis[ãa]o favor[áa]vel|progress[ãa]o (concedida|deferida)/i;
const NAO_E_RESULTADO = /negad|indefer|pleitead|peticionad|requerid|pedido de|impetrad|busca(-se|ndo)|liberdade revogada/i;

export function vitorias(andamentos: Andamento[], processos: Processo[], clientes: Cliente[], ano: string): Vitoria[] {
  const proc = new Map(processos.map((p) => [p.id, p]));
  const nomes = new Map(clientes.map((c) => [c.id, c.nome]));
  // uma por caso: "liminar concedida" e "alvará expedido" são a mesma vitória
  const porCaso = new Map<string, Vitoria>();
  for (const a of [...andamentos].sort((x, y) => x.data.localeCompare(y.data))) {
    if (!a.data.startsWith(ano) || porCaso.has(a.processo_id)) continue;
    if (!GANHOU.test(a.descricao) || NAO_E_RESULTADO.test(a.descricao)) continue;
    const clienteId = proc.get(a.processo_id)?.cliente_id;
    porCaso.set(a.processo_id, {
      data: a.data,
      cliente: (clienteId && nomes.get(clienteId)) || "Caso sem cliente vinculado",
      texto: a.descricao,
    });
  }
  return [...porCaso.values()];
}

export interface Retrospectiva {
  ano: string;
  anoFechado: boolean;
  total: number;
  nRecebimentos: number;
  anoAnterior: string;
  totalAnterior: number;
  /** Variação contra o ano anterior inteiro. null sem base de comparação. */
  variacaoTotal: number | null;
  /** Recebimentos marcados como excepcionais, e o ano sem eles. */
  excepcional: number;
  totalSemExcepcional: number;
  variacaoSemExcepcional: number | null;
  porMes: number[]; // sem os excepcionais
  mesesDecorridos: number;
  melhorMes: number; // 0..11
  clientesPagantes: number;
  recebimentoTipico: number; // mediana
  maisConstante: { nome: string; meses: number } | null;
  top: ClienteFaturamento[];
  porDiaSemana: number[]; // domingo = 0
  diaRecorde: { data: string; quantidade: number } | null;
  casosAtivos: number;
  casosEncerrados: number;
  audiencias: number;
  andamentosNoAno: number;
  vitorias: Vitoria[];
  perdoado: number;
  emAtraso: number;
  devedores: number;
  proximoAno: string;
  agendadoProximoAno: number;
  parcelasProximoAno: number;
  /** O que os dados mostram que falta cuidar. */
  pendencias: {
    semNumero: number;
    devedoresSemTelefone: number;
    prazosNoAno: number;
    ultimoAndamento: string | null;
    diasSemAndamento: number | null;
    numerosRepetidos: number;
  };
}

function mediana(v: number[]): number {
  if (v.length === 0) return 0;
  const o = [...v].sort((a, b) => a - b);
  const m = o.length >> 1;
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}

export function montarRetrospectiva(
  dados: {
    lancamentos: Lancamento[];
    clientes: Cliente[];
    processos: Processo[];
    andamentos: Andamento[];
    eventos: EventoAgenda[];
    prazos: Prazo[];
  },
  ano: string,
  hojeISO: string
): Retrospectiva {
  const { lancamentos, clientes, processos, andamentos, eventos, prazos } = dados;
  const nomes = new Map(clientes.map((c) => [c.id, c.nome]));
  const receitas = lancamentos.filter((l) => l.tipo === "receita");
  const pagos = receitas.filter((l) => l.pago_em?.startsWith(ano));

  const resumo = resumoAno(lancamentos, ano, hojeISO);
  const anoAnterior = String(Number(ano) - 1);
  const totalAnterior = resumoAno(lancamentos, anoAnterior, hojeISO).total;
  const totalSemExcepcional = resumo.total - resumo.totalDiluido;

  // Excepcional fica fora (e não diluído): aqui a pergunta é em qual mês o
  // trabalho do dia a dia rendeu mais.
  const porMes: number[] = new Array(12).fill(0);
  const porDiaSemana: number[] = new Array(7).fill(0);
  const porDia = new Map<string, number>();
  const mesesPorCliente = new Map<string, Set<string>>();
  for (const l of pagos) {
    const dia = l.pago_em!.slice(0, 10);
    if (!l.diluido) porMes[Number(dia.slice(5, 7)) - 1] += l.valor;
    porDiaSemana[new Date(`${dia}T12:00:00`).getDay()]++;
    porDia.set(dia, (porDia.get(dia) ?? 0) + 1);
    if (l.cliente_id) {
      const s = mesesPorCliente.get(l.cliente_id) ?? new Set<string>();
      s.add(dia.slice(0, 7));
      mesesPorCliente.set(l.cliente_id, s);
    }
  }
  const constante = [...mesesPorCliente.entries()].sort((a, b) => b[1].size - a[1].size)[0];
  const recorde = [...porDia.entries()].sort((a, b) => b[1] - a[1])[0];

  const atrasados = receitas.filter((l) => statusLancamento(l) === "atrasado");
  const idsDevedores = new Set(atrasados.map((l) => l.cliente_id).filter((id): id is string => !!id));
  const proximoAno = String(Number(ano) + 1);
  const aVencer = receitas.filter((l) => statusLancamento(l) === "pendente" && l.vencimento.startsWith(proximoAno));

  const ativos = processos.filter((p) => faseCarteira(p) !== null);
  const numeros = ativos.map((p) => (p.numero_cnj ?? "").replace(/\D/g, "")).filter((n) => n.length === 20);
  const ultimoAndamento = andamentos.reduce<string | null>(
    (m, a) => (a.data <= hojeISO && (!m || a.data > m) ? a.data : m),
    null
  );
  const soma = (ls: Lancamento[]) => ls.reduce((s, l) => s + l.valor, 0);

  return {
    ano,
    anoFechado: hojeISO.slice(0, 4) > ano,
    total: resumo.total,
    nRecebimentos: resumo.nRecebimentos,
    anoAnterior,
    totalAnterior,
    variacaoTotal: variacao(resumo.total, totalAnterior),
    excepcional: resumo.totalDiluido,
    totalSemExcepcional,
    variacaoSemExcepcional: variacao(totalSemExcepcional, totalAnterior),
    porMes,
    mesesDecorridos: resumo.mesesDecorridos,
    melhorMes: porMes.indexOf(Math.max(...porMes)),
    clientesPagantes: mesesPorCliente.size,
    recebimentoTipico: mediana(pagos.map((l) => l.valor)),
    maisConstante:
      constante && constante[1].size >= 3
        ? { nome: nomes.get(constante[0]) ?? "Cliente sem nome", meses: constante[1].size }
        : null,
    top: topClientes(lancamentos, clientes, ano, 5),
    porDiaSemana,
    diaRecorde: recorde && recorde[1] >= 3 ? { data: recorde[0], quantidade: recorde[1] } : null,
    casosAtivos: ativos.length,
    casosEncerrados: processos.length - ativos.length,
    audiencias: eventos.filter((e) => e.tipo === "audiencia" && e.inicio.startsWith(ano) && e.inicio.slice(0, 10) <= hojeISO)
      .length,
    andamentosNoAno: andamentos.filter((a) => a.data.startsWith(ano)).length,
    vitorias: vitorias(andamentos, processos, clientes, ano),
    perdoado: soma(receitas.filter((l) => l.perdoado_em?.startsWith(ano) && !l.pago_em)),
    emAtraso: soma(atrasados),
    devedores: idsDevedores.size,
    proximoAno,
    agendadoProximoAno: soma(aVencer),
    parcelasProximoAno: aVencer.length,
    pendencias: {
      semNumero: ativos.filter((p) => !p.numero_cnj?.trim()).length,
      devedoresSemTelefone: clientes.filter((c) => idsDevedores.has(c.id) && !c.telefone?.trim()).length,
      prazosNoAno: prazos.filter((p) => p.data_limite.startsWith(ano)).length,
      ultimoAndamento,
      diasSemAndamento: ultimoAndamento ? -diasAteISO(ultimoAndamento) : null,
      numerosRepetidos: numeros.length - new Set(numeros).size,
    },
  };
}
