"use client";

import { useMemo, useState } from "react";
import { calcularRescisao, compararModalidades } from "@/lib/rescisao/calcular";
import { addDias, iso, parse } from "@/lib/rescisao/datas";
import { ANO_TABELAS } from "@/lib/rescisao/tabelas2026";
import { CONVENCOES, buscarConvencao, salarioProfessor } from "@/lib/rescisao/convencoes";
import {
  MODALIDADES,
  type Aviso,
  type Categoria,
  type EntradaRescisao,
  type Estabilidade,
  type Modalidade,
  type RegimeEmpresa,
  type ResultadoRescisao,
  type TipoEstabilidade,
  type Verba,
} from "@/lib/rescisao/tipos";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataBr = (s: string) => (s ? s.split("-").reverse().join("/") : "");
const num = (s: string) => {
  const n = parseFloat(s.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};

const ESTABILIDADES: Record<TipoEstabilidade, string> = {
  gestante: "Gestante / adoção",
  acidente_trabalho: "Acidente de trabalho",
  cipa: "Membro da CIPA",
  dirigente_sindical: "Dirigente sindical",
  representante_empregados: "Representante dos empregados",
  pre_aposentadoria: "Pré-aposentadoria (convenção)",
  outra: "Outra",
};

const CATEGORIAS: Record<Categoria, string> = {
  clt: "Empregado CLT",
  domestico: "Empregado doméstico",
  aprendiz: "Aprendiz",
  intermitente: "Intermitente",
};

const AVISOS: Record<Aviso, string> = {
  indenizado: "Indenizado",
  trabalhado: "Trabalhado",
  dispensado: "Dispensado / não se aplica",
  nao_cumprido: "Não cumprido pelo empregado",
};

const REGIMES: Record<RegimeEmpresa, string> = {
  lucro_presumido_real: "Lucro Presumido ou Real",
  simples_anexo_iv: "Simples Nacional – Anexo IV",
  simples_demais: "Simples Nacional – demais anexos",
  domestico: "Empregador doméstico",
};

const PRAZO = new Set<Modalidade>(["termino_contrato_prazo", "antecipacao_empregador", "antecipacao_empregado"]);

type Form = Record<string, string>;

const inicial: Form = {
  modalidade: "sem_justa_causa",
  categoria: "clt",
  dataAdmissao: "2022-03-10",
  dataAfastamento: "2026-11-20",
  dataFimContrato: "",
  clausula: "nao",
  aviso: "indenizado",
  salarioBase: "3000",
  mediaVariaveis: "",
  adicionaisFixos: "",
  diasSaldo: "",
  feriasVencidas: "0",
  feriasEmDobro: "0",
  faltas: "0",
  adiantado13: "",
  dependentes: "0",
  filhos: "0",
  pensao: "",
  consignado: "",
  consignadoPct: "35",
  vt: "",
  adiantamentos: "",
  outros: "",
  cobrar480: "nao",
  saldoFgts: "",
  mesDataBase: "",
  solicitacao: "1",
  media3: "",
  meses36: "",
  regime: "lucro_presumido_real",
  rat: "2",
  terceiros: "5,8",
  convencaoId: "",
  salarioAula: "",
  aulasSemanais: "",
  adicionalPesquisa: "nao",
  adicionalPedagogico: "nao",
  dataAposentadoria: "",
  semRegistro: "nao",
  dataInicioReal: "",
  decimoPagoSemRegistro: "nao",
  porteEmpresa: "me_epp",
};

function montarEntrada(f: Form, estabilidades: Estabilidade[]): EntradaRescisao {
  const opt = (s: string) => (s.trim() === "" ? undefined : num(s));
  return {
    modalidade: f.modalidade as Modalidade,
    categoria: f.categoria as Categoria,
    dataAdmissao: f.dataAdmissao,
    dataAfastamento: f.dataAfastamento,
    dataFimContrato: f.dataFimContrato || undefined,
    clausulaAssecuratoria: f.clausula === "sim",
    aviso: f.aviso as Aviso,
    salarioBase: num(f.salarioBase),
    mediaVariaveis: opt(f.mediaVariaveis),
    adicionaisFixos: opt(f.adicionaisFixos),
    diasSaldoSalario: opt(f.diasSaldo),
    feriasVencidas: num(f.feriasVencidas),
    feriasVencidasEmDobro: num(f.feriasEmDobro),
    faltasPeriodoAtual: num(f.faltas),
    decimoTerceiroAdiantado: opt(f.adiantado13),
    dependentesIrrf: num(f.dependentes),
    filhosSalarioFamilia: num(f.filhos),
    pensaoAlimenticia: opt(f.pensao),
    consignadoSaldoDevedor: opt(f.consignado),
    consignadoPercentual: num(f.consignadoPct) / 100,
    valeTransporteDesconto: opt(f.vt),
    adiantamentos: opt(f.adiantamentos),
    outrosDescontos: opt(f.outros),
    cobrarIndenizacao480: f.cobrar480 === "sim",
    saldoFgtsRescisorio: opt(f.saldoFgts),
    mesDataBase: opt(f.mesDataBase),
    estabilidades,
    seguro: { solicitacao: num(f.solicitacao), mediaUltimos3: opt(f.media3), mesesTrabalhados36: opt(f.meses36) },
    empresa: { regime: f.regime as RegimeEmpresa, ratFap: num(f.rat) / 100, terceiros: num(f.terceiros) / 100 },
    convencaoId: f.convencaoId || undefined,
    dataAposentadoriaPrevista: f.dataAposentadoria || undefined,
    semRegistro:
      f.semRegistro === "sim" && f.dataInicioReal
        ? { dataInicioReal: f.dataInicioReal, decimoTerceiroPago: f.decimoPagoSemRegistro === "sim" }
        : undefined,
    porteEmpresa: f.porteEmpresa as "me_epp" | "demais",
  };
}

export default function Calculadora() {
  const [f, setF] = useState<Form>(inicial);
  const [estabilidades, setEstabilidades] = useState<Estabilidade[]>([]);
  const [aba, setAba] = useState<"demonstrativo" | "comparar" | "custo" | "checklist">("demonstrativo");
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF((s) => ({ ...s, [k]: e.target.value }));

  const { resultado, erro, entrada } = useMemo(() => {
    try {
      const entrada = montarEntrada(f, estabilidades);
      return { resultado: calcularRescisao(entrada), erro: null, entrada };
    } catch (e) {
      return { resultado: null, erro: (e as Error).message, entrada: null };
    }
  }, [f, estabilidades]);

  const ehPrazo = PRAZO.has(f.modalidade as Modalidade);

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-8">
      <header className="no-print mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Calculadora de Rescisão Trabalhista</h1>
          <p className="text-sm text-slate-600">
            Todas as modalidades da CLT, doméstico, aprendiz e intermitente. Tabelas de INSS, IRRF e seguro-desemprego de {ANO_TABELAS}.
          </p>
        </div>
        <button
          onClick={() => window.print()}
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700"
        >
          Imprimir / salvar PDF
        </button>
      </header>

      <div className="grid gap-6 lg:grid-cols-[420px_1fr]">
        <form className="no-print flex flex-col gap-4" onSubmit={(e) => e.preventDefault()}>
          <section className="cartao grid gap-3">
            <h2 className="font-semibold">Contrato e desligamento</h2>
            <label className="campo">
              <span>Modalidade</span>
              <select value={f.modalidade} onChange={set("modalidade")}>
                {Object.entries(MODALIDADES).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="campo">
                <span>Categoria</span>
                <select value={f.categoria} onChange={set("categoria")}>
                  {Object.entries(CATEGORIAS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </label>
              <label className="campo">
                <span>Aviso prévio</span>
                <select value={f.aviso} onChange={set("aviso")}>
                  {Object.entries(AVISOS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </label>
              <label className="campo">
                <span>Admissão</span>
                <input type="date" value={f.dataAdmissao} onChange={set("dataAdmissao")} />
              </label>
              <label className="campo">
                <span>Último dia trabalhado</span>
                <input type="date" value={f.dataAfastamento} onChange={set("dataAfastamento")} />
              </label>
              {(ehPrazo || f.categoria === "aprendiz") && (
                <>
                  <label className="campo">
                    <span>Fim previsto do contrato</span>
                    <input type="date" value={f.dataFimContrato} onChange={set("dataFimContrato")} />
                  </label>
                  <label className="campo">
                    <span>Cláusula do art. 481?</span>
                    <select value={f.clausula} onChange={set("clausula")}>
                      <option value="nao">Não</option>
                      <option value="sim">Sim</option>
                    </select>
                  </label>
                </>
              )}
            </div>
          </section>

          <SecaoConvencao f={f} setF={setF} set={set} />

          <section className="cartao grid grid-cols-2 gap-3">
            <h2 className="col-span-2 font-semibold">Trabalhou sem registro?</h2>
            <label className="campo">
              <span>Houve período sem carteira?</span>
              <select value={f.semRegistro} onChange={set("semRegistro")}>
                <option value="nao">Não</option>
                <option value="sim">Sim</option>
              </select>
            </label>
            {f.semRegistro === "sim" && (
              <>
                <label className="campo">
                  <span>Início real do trabalho</span>
                  <input type="date" value={f.dataInicioReal} onChange={set("dataInicioReal")} />
                </label>
                <label className="campo">
                  <span>13º desse período foi pago?</span>
                  <select value={f.decimoPagoSemRegistro} onChange={set("decimoPagoSemRegistro")}>
                    <option value="nao">Não</option>
                    <option value="sim">Sim, por fora</option>
                  </select>
                </label>
                <label className="campo">
                  <span>Porte da empresa</span>
                  <select value={f.porteEmpresa} onChange={set("porteEmpresa")}>
                    <option value="me_epp">ME ou EPP</option>
                    <option value="demais">Demais</option>
                  </select>
                </label>
                <p className="col-span-2 text-xs text-slate-500">
                  Em &quot;Admissão&quot;, informe a data em que a carteira foi assinada. Se nunca foi, use o dia seguinte ao último dia trabalhado sem registro.
                </p>
              </>
            )}
          </section>

          <section className="cartao grid grid-cols-2 gap-3">
            <h2 className="col-span-2 font-semibold">Remuneração</h2>
            <label className="campo"><span>Salário base (R$)</span><input inputMode="decimal" value={f.salarioBase} onChange={set("salarioBase")} /></label>
            <label className="campo"><span>Média de variáveis (R$)</span><input inputMode="decimal" value={f.mediaVariaveis} onChange={set("mediaVariaveis")} placeholder="HE, comissões" /></label>
            <label className="campo"><span>Adicionais fixos (R$)</span><input inputMode="decimal" value={f.adicionaisFixos} onChange={set("adicionaisFixos")} placeholder="Insalub., pericul." /></label>
            <label className="campo"><span>Dias de saldo</span><input inputMode="numeric" value={f.diasSaldo} onChange={set("diasSaldo")} placeholder="automático" /></label>
          </section>

          <section className="cartao grid grid-cols-2 gap-3">
            <h2 className="col-span-2 font-semibold">Férias e 13º</h2>
            <label className="campo"><span>Períodos de férias vencidas</span><input inputMode="numeric" value={f.feriasVencidas} onChange={set("feriasVencidas")} /></label>
            <label className="campo"><span>Desses, vencidos em dobro</span><input inputMode="numeric" value={f.feriasEmDobro} onChange={set("feriasEmDobro")} /></label>
            <label className="campo"><span>Faltas no período atual</span><input inputMode="numeric" value={f.faltas} onChange={set("faltas")} /></label>
            <label className="campo"><span>13º já adiantado (R$)</span><input inputMode="decimal" value={f.adiantado13} onChange={set("adiantado13")} /></label>
          </section>

          <section className="cartao grid grid-cols-2 gap-3">
            <h2 className="col-span-2 font-semibold">Descontos</h2>
            <label className="campo"><span>Dependentes (IR)</span><input inputMode="numeric" value={f.dependentes} onChange={set("dependentes")} /></label>
            <label className="campo"><span>Filhos até 14 anos</span><input inputMode="numeric" value={f.filhos} onChange={set("filhos")} /></label>
            <label className="campo"><span>Pensão alimentícia (R$)</span><input inputMode="decimal" value={f.pensao} onChange={set("pensao")} /></label>
            <label className="campo"><span>Vale-transporte (R$)</span><input inputMode="decimal" value={f.vt} onChange={set("vt")} /></label>
            <label className="campo"><span>Consignado: saldo devedor</span><input inputMode="decimal" value={f.consignado} onChange={set("consignado")} /></label>
            <label className="campo"><span>Consignado: % garantia</span><input inputMode="decimal" value={f.consignadoPct} onChange={set("consignadoPct")} /></label>
            <label className="campo"><span>Adiantamentos (R$)</span><input inputMode="decimal" value={f.adiantamentos} onChange={set("adiantamentos")} /></label>
            <label className="campo"><span>Outros descontos (R$)</span><input inputMode="decimal" value={f.outros} onChange={set("outros")} /></label>
            {f.modalidade === "antecipacao_empregado" && (
              <label className="campo col-span-2">
                <span>Cobrar indenização do art. 480?</span>
                <select value={f.cobrar480} onChange={set("cobrar480")}>
                  <option value="nao">Não</option>
                  <option value="sim">Sim</option>
                </select>
              </label>
            )}
          </section>

          <section className="cartao grid grid-cols-2 gap-3">
            <h2 className="col-span-2 font-semibold">FGTS, seguro e empresa</h2>
            <label className="campo"><span>Saldo FGTS p/ fins rescisórios</span><input inputMode="decimal" value={f.saldoFgts} onChange={set("saldoFgts")} placeholder="do extrato" /></label>
            <label className="campo">
              <span>Mês da data-base</span>
              <select value={f.mesDataBase} onChange={set("mesDataBase")}>
                <option value="">Não informar</option>
                {["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"].map((m, i) => (
                  <option key={m} value={String(i + 1)}>{m}</option>
                ))}
              </select>
            </label>
            <label className="campo">
              <span>Pedido de seguro</span>
              <select value={f.solicitacao} onChange={set("solicitacao")}>
                <option value="1">1ª vez</option>
                <option value="2">2ª vez</option>
                <option value="3">3ª vez ou mais</option>
              </select>
            </label>
            <label className="campo"><span>Média 3 últimos salários</span><input inputMode="decimal" value={f.media3} onChange={set("media3")} placeholder="automático" /></label>
            <label className="campo col-span-2">
              <span>Regime tributário da empresa</span>
              <select value={f.regime} onChange={set("regime")}>
                {Object.entries(REGIMES).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </label>
            {f.regime === "lucro_presumido_real" || f.regime === "simples_anexo_iv" ? (
              <>
                <label className="campo"><span>RAT × FAP (%)</span><input inputMode="decimal" value={f.rat} onChange={set("rat")} /></label>
                <label className="campo"><span>Terceiros (%)</span><input inputMode="decimal" value={f.terceiros} onChange={set("terceiros")} /></label>
              </>
            ) : null}
          </section>

          <section className="cartao grid gap-3">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Estabilidades</h2>
              <button
                type="button"
                className="text-sm font-medium text-slate-900 underline"
                onClick={() => setEstabilidades((s) => [...s, { tipo: "gestante", ate: iso(addDias(parse(f.dataAfastamento), 150)) }])}
              >
                + adicionar
              </button>
            </div>
            {estabilidades.length === 0 && <p className="text-sm text-slate-500">Nenhuma informada. Gestante, acidente, CIPA, dirigente sindical…</p>}
            {estabilidades.map((est, i) => (
              <div key={i} className="grid grid-cols-[1fr_140px_auto] items-end gap-2">
                <label className="campo">
                  <span>Tipo</span>
                  <select
                    value={est.tipo}
                    onChange={(e) => setEstabilidades((s) => s.map((x, j) => (j === i ? { ...x, tipo: e.target.value as TipoEstabilidade } : x)))}
                  >
                    {Object.entries(ESTABILIDADES).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </label>
                <label className="campo">
                  <span>Garantia até</span>
                  <input
                    type="date"
                    value={est.ate}
                    onChange={(e) => setEstabilidades((s) => s.map((x, j) => (j === i ? { ...x, ate: e.target.value } : x)))}
                  />
                </label>
                <button type="button" className="pb-2 text-sm text-red-600" onClick={() => setEstabilidades((s) => s.filter((_, j) => j !== i))}>
                  remover
                </button>
              </div>
            ))}
          </section>
        </form>

        <div className="flex flex-col gap-4">
          {erro && <div className="cartao border-red-300 text-red-700">{erro}</div>}
          {resultado && entrada && (
            <>
              <Resumo r={resultado} />
              {resultado.convencao && (
                <p className="no-print text-sm text-slate-600">
                  Convenção aplicada: <strong>{resultado.convencao.nome}</strong>.{" "}
                  <a className="underline" href={resultado.convencao.fonte} target="_blank" rel="noreferrer">
                    Ver texto
                  </a>
                </p>
              )}
              <Alertas r={resultado} />
              <nav className="no-print flex flex-wrap gap-2">
                {(
                  [
                    ["demonstrativo", "Demonstrativo"],
                    ["comparar", "Comparar modalidades"],
                    ["custo", "Custo para a empresa"],
                    ["checklist", "Checklist e prazos"],
                  ] as const
                ).map(([k, v]) => (
                  <button
                    key={k}
                    onClick={() => setAba(k)}
                    className={`rounded-full px-4 py-1.5 text-sm font-medium ${aba === k ? "bg-slate-900 text-white" : "bg-white text-slate-700 ring-1 ring-slate-300"}`}
                  >
                    {v}
                  </button>
                ))}
              </nav>
              {aba === "demonstrativo" && <Demonstrativo r={resultado} />}
              {aba === "comparar" && <Comparar e={entrada} />}
              {aba === "custo" && <Custo r={resultado} />}
              {aba === "checklist" && <Checklist r={resultado} />}
            </>
          )}
          <p className="text-xs text-slate-500">
            Estimativa com base na CLT e nas tabelas oficiais de {ANO_TABELAS}. A convenção coletiva da categoria pode alterar valores. Confira antes de pagar.
          </p>
        </div>
      </div>
    </main>
  );
}

function Resumo({ r }: { r: ResultadoRescisao }) {
  const itens = [
    ["Líquido a receber", brl(r.totais.liquido)],
    ["Proventos", brl(r.totais.proventos)],
    ["Descontos", brl(r.totais.descontos)],
    ["Multa FGTS", `${brl(r.fgts.multa)} (${Math.round(r.fgts.percentualMulta * 100)}%)`],
    ["Seguro-desemprego", r.seguroDesemprego.elegivel ? `${r.seguroDesemprego.parcelas} × ${brl(r.seguroDesemprego.valorParcela)}` : "Não"],
    ["Pagar até", dataBr(r.prazoPagamento)],
  ];
  return (
    <section className="cartao grid grid-cols-2 gap-4 sm:grid-cols-3">
      {itens.map(([k, v], i) => (
        <div key={k}>
          <div className="text-xs uppercase tracking-wide text-slate-500">{k}</div>
          <div className={`num font-semibold ${i === 0 ? "text-2xl" : "text-lg"}`}>{v}</div>
        </div>
      ))}
    </section>
  );
}

function Alertas({ r }: { r: ResultadoRescisao }) {
  const cor = { critico: "border-red-300 bg-red-50 text-red-800", atencao: "border-amber-300 bg-amber-50 text-amber-900", info: "border-slate-200 bg-slate-50 text-slate-700" };
  return (
    <section className="no-print flex flex-col gap-2">
      {r.alertas.map((a, i) => (
        <div key={i} className={`rounded-lg border px-4 py-2 text-sm ${cor[a.nivel]}`}>
          {a.mensagem}
        </div>
      ))}
    </section>
  );
}

function TabelaVerbas({ titulo, linhas, total }: { titulo: string; linhas: Verba[]; total: number }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-slate-300 text-left text-xs uppercase text-slate-500">
          <th className="py-2">{titulo}</th>
          <th>Ref.</th>
          <th className="text-right">Valor</th>
        </tr>
      </thead>
      <tbody>
        {linhas.map((v) => (
          <tr key={v.codigo} className="border-b border-slate-100 align-top">
            <td className="py-2">
              <div>{v.descricao}</div>
              <div className="text-xs text-slate-500">{v.memoria}</div>
            </td>
            <td className="py-2 text-slate-600">{v.referencia}</td>
            <td className="num py-2 text-right">{brl(v.valor)}</td>
          </tr>
        ))}
        <tr className="font-semibold">
          <td className="py-2">Total</td>
          <td />
          <td className="num py-2 text-right">{brl(total)}</td>
        </tr>
      </tbody>
    </table>
  );
}

function Demonstrativo({ r }: { r: ResultadoRescisao }) {
  const e = r.entrada;
  const prov = r.verbas.filter((v) => v.grupo === "provento");
  const desc = r.verbas.filter((v) => v.grupo === "desconto");
  return (
    <section className="cartao flex flex-col gap-5">
      <div>
        <h2 className="text-lg font-semibold">Demonstrativo de verbas rescisórias</h2>
        <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
          <div><dt className="text-slate-500">Modalidade</dt><dd>{MODALIDADES[e.modalidade]}</dd></div>
          <div><dt className="text-slate-500">Admissão</dt><dd>{dataBr(e.dataAdmissao)}</dd></div>
          <div><dt className="text-slate-500">Afastamento</dt><dd>{dataBr(e.dataAfastamento)}</dd></div>
          <div><dt className="text-slate-500">Data projetada</dt><dd>{dataBr(r.dataProjetada)}</dd></div>
          <div><dt className="text-slate-500">Remuneração base</dt><dd className="num">{brl(r.remuneracao)}</dd></div>
          <div><dt className="text-slate-500">Aviso prévio</dt><dd>{r.diasAviso ? `${r.diasAviso} dias` : "Não se aplica"}</dd></div>
          <div><dt className="text-slate-500">Tempo de serviço</dt><dd>{r.tempoServico.anos} anos e {r.tempoServico.meses} meses</dd></div>
          <div><dt className="text-slate-500">FGTS da rescisão</dt><dd className="num">{brl(r.fgts.depositoRescisao)}</dd></div>
          <div><dt className="text-slate-500">Saque FGTS</dt><dd>{r.fgts.saque}</dd></div>
        </dl>
      </div>
      <TabelaVerbas titulo="Proventos" linhas={prov} total={r.totais.proventos} />
      <TabelaVerbas titulo="Descontos" linhas={desc} total={r.totais.descontos} />
      <div className="flex justify-between border-t-2 border-slate-900 pt-3 text-lg font-semibold">
        <span>Valor líquido</span>
        <span className="num">{brl(r.totais.liquido)}</span>
      </div>
      <div className="print-only mt-16 grid grid-cols-2 gap-12 text-center text-sm">
        <div className="border-t border-slate-900 pt-2">Empregador</div>
        <div className="border-t border-slate-900 pt-2">Empregado</div>
      </div>
    </section>
  );
}

function Comparar({ e }: { e: EntradaRescisao }) {
  const lista: Modalidade[] = ["sem_justa_causa", "acordo", "pedido_demissao", "justa_causa"];
  const linhas = compararModalidades(e, lista);
  return (
    <section className="cartao">
      <h2 className="mb-1 text-lg font-semibold">Comparação entre modalidades</h2>
      <p className="mb-3 text-sm text-slate-600">Mesmo empregado e mesma data. Útil para decidir entre dispensa e acordo.</p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-300 text-left text-xs uppercase text-slate-500">
              <th className="py-2">Modalidade</th>
              <th className="text-right">Líquido empregado</th>
              <th className="text-right">Multa FGTS</th>
              <th>Saque FGTS</th>
              <th className="text-right">Seguro (total)</th>
              <th className="text-right">Custo empresa</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.modalidade} className="border-b border-slate-100">
                <td className="py-2">{MODALIDADES[l.modalidade]}</td>
                <td className="num text-right">{brl(l.liquidoEmpregado)}</td>
                <td className="num text-right">{brl(l.multaFgts)}</td>
                <td>{l.saqueFgts}</td>
                <td className="num text-right">{brl(l.seguroTotal)}</td>
                <td className="num text-right font-semibold">{brl(l.custoEmpresa)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Custo({ r }: { r: ResultadoRescisao }) {
  const c = r.custoEmpresa;
  const linhas: [string, number][] = [
    ["Verbas rescisórias (bruto)", c.verbas],
    ["FGTS da rescisão", c.fgts],
    ["Multa do FGTS", c.multaFgts],
    ["INSS patronal sobre verbas salariais", c.inssPatronal],
    ...(r.semRegistro
      ? ([
          ["FGTS em atraso do período sem registro", r.semRegistro.fgtsAtrasado],
          ["INSS em atraso do período sem registro (sem juros e multa)", r.semRegistro.inssAtrasado],
        ] as [string, number][])
      : []),
  ];
  return (
    <section className="cartao">
      <h2 className="mb-3 text-lg font-semibold">Custo para a empresa</h2>
      <table className="w-full text-sm">
        <tbody>
          {linhas.map(([k, v]) => (
            <tr key={k} className="border-b border-slate-100">
              <td className="py-2">{k}</td>
              <td className="num text-right">{brl(v)}</td>
            </tr>
          ))}
          <tr className="font-semibold">
            <td className="py-2">Total</td>
            <td className="num text-right">{brl(c.total)}</td>
          </tr>
        </tbody>
      </table>
      {r.semRegistro && (
        <p className="mt-3 rounded-lg bg-red-50 px-4 py-2 text-sm text-red-800">
          Falta de registro: multa administrativa de {brl(r.semRegistro.multaAdministrativa)} por empregado (art. 47 da CLT), além de juros e multa sobre FGTS e INSS em atraso.
        </p>
      )}
      {c.indenizacaoEstabilidade > 0 && (
        <p className="mt-3 rounded-lg bg-red-50 px-4 py-2 text-sm text-red-800">
          Risco adicional por estabilidade: {brl(c.indenizacaoEstabilidade)} se houver condenação ou acordo judicial.
        </p>
      )}
    </section>
  );
}

function Checklist({ r }: { r: ResultadoRescisao }) {
  const afast = parse(r.entrada.dataAfastamento);
  const ate10 = dataBr(iso(addDias(afast, 10)));
  const passos: [string, string][] = [
    ["Verificar estabilidades, data-base, convenção coletiva e férias vencidas", "Antes de comunicar"],
    ["Comunicar por escrito (aviso prévio ou carta de dispensa) com assinatura do empregado", "Na comunicação"],
    ["Consultar consignados no Emprega Brasil e guardar saldo devedor e percentual", "Antes do cálculo"],
    ["Exame demissional (dispensável se o último tem menos de 135 ou 90 dias, NR-7)", `Até ${ate10}`],
    ["Enviar o evento S-2299 ao eSocial", `Até ${ate10}`],
    ["Recolher FGTS rescisório e multa pelo FGTS Digital", `Até ${ate10}`],
    ["Pagar as verbas por depósito ou PIX na conta do empregado", `Até ${ate10}`],
    ["Entregar TRCT, comprovante de pagamento, comunicação do seguro-desemprego e PPP se aplicável", `Até ${ate10}`],
  ];
  return (
    <section className="cartao">
      <h2 className="mb-1 text-lg font-semibold">Checklist do desligamento</h2>
      <p className="mb-3 text-sm text-slate-600">
        Atrasar verbas ou documentos gera multa de 1 salário (art. 477, §8º). Verbas incontroversas não pagas na primeira audiência têm acréscimo de 50% (art. 467).
      </p>
      <ol className="flex flex-col gap-2 text-sm">
        {passos.map(([p, quando], i) => (
          <li key={i} className="flex items-start gap-3">
            <input type="checkbox" className="mt-1" />
            <span className="flex-1">{p}</span>
            <span className="whitespace-nowrap text-slate-500">{quando}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function SecaoConvencao({
  f,
  setF,
  set,
}: {
  f: Form;
  setF: React.Dispatch<React.SetStateAction<Form>>;
  set: (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => void;
}) {
  const cct = buscarConvencao(f.convencaoId);
  const ehProfessor = !!cct?.pisoHoraAula;
  const aplicarSalarioAula = () => {
    const adic = (f.adicionalPesquisa === "sim" ? 0.05 : 0) + (f.adicionalPedagogico === "sim" ? 0.035 : 0);
    const v = salarioProfessor(num(f.salarioAula), num(f.aulasSemanais), adic);
    setF((s) => ({ ...s, salarioBase: String(v).replace(".", ",") }));
  };
  return (
    <section className="cartao grid grid-cols-2 gap-3">
      <h2 className="col-span-2 font-semibold">Convenção coletiva</h2>
      <label className="campo col-span-2">
        <span>Categoria / convenção</span>
        <select value={f.convencaoId} onChange={set("convencaoId")}>
          <option value="">Nenhuma (só CLT)</option>
          {CONVENCOES.map((c) => (
            <option key={c.id} value={c.id}>{c.nome}</option>
          ))}
        </select>
      </label>
      {cct && <p className="col-span-2 text-xs text-slate-500">{cct.partes}. Data-base em {String(cct.mesDataBase).padStart(2, "0")}/{"01"}.</p>}
      {ehProfessor && (
        <>
          <label className="campo">
            <span>Salário-aula (R$)</span>
            <input inputMode="decimal" value={f.salarioAula} onChange={set("salarioAula")} placeholder={`piso ${cct!.pisoHoraAula![0].valor.toFixed(2).replace(".", ",")}`} />
          </label>
          <label className="campo">
            <span>Aulas por semana</span>
            <input inputMode="numeric" value={f.aulasSemanais} onChange={set("aulasSemanais")} />
          </label>
          <label className="campo">
            <span>Adicional 5% (pesquisa)</span>
            <select value={f.adicionalPesquisa} onChange={set("adicionalPesquisa")}>
              <option value="nao">Não</option>
              <option value="sim">Sim</option>
            </select>
          </label>
          <label className="campo">
            <span>Adicional 3,5% (pedagógico)</span>
            <select value={f.adicionalPedagogico} onChange={set("adicionalPedagogico")}>
              <option value="nao">Não</option>
              <option value="sim">Sim</option>
            </select>
          </label>
          <button
            type="button"
            onClick={aplicarSalarioAula}
            className="col-span-2 rounded-md border border-slate-900 px-3 py-2 text-sm font-medium hover:bg-slate-100"
          >
            Calcular salário mensal (5,25 × aulas × salário-aula) e usar como salário base
          </button>
        </>
      )}
      {cct?.preAposentadoria && (
        <label className="campo col-span-2">
          <span>Data em que terá direito à aposentadoria (se souber)</span>
          <input type="date" value={f.dataAposentadoria} onChange={set("dataAposentadoria")} />
        </label>
      )}
    </section>
  );
}
