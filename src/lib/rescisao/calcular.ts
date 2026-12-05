import {
  addAnos,
  addDias,
  addMeses,
  anosCompletos,
  avos13NoAno,
  avosPorPeriodo,
  diasEntre,
  iso,
  mesesCompletos,
  parse,
  ultimoDiaMes,
} from "./datas";
import { buscarConvencao } from "./convencoes";
import { SALARIO_FAMILIA, SALARIO_MINIMO } from "./tabelas2026";
import type { Alerta, EntradaRescisao, Estabilidade, Modalidade, ResultadoRescisao, Verba } from "./tipos";
import { calcularInss, calcularIrrf, parcelasSeguro, r2, valorParcelaSeguro } from "./tributos";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

type TipoAviso = "proporcional" | "metade" | "empregado_30" | "nenhum";

interface Regras {
  aviso: TipoAviso;
  /** Fator sobre 13º e férias proporcionais. */
  proporcionais: number;
  multaFgts: number;
  saque: string;
  seguro: boolean;
  dataBase: boolean;
}

function regras(m: Modalidade): Regras {
  switch (m) {
    case "sem_justa_causa":
    case "rescisao_indireta":
      return { aviso: "proporcional", proporcionais: 1, multaFgts: 0.4, saque: "Integral", seguro: true, dataBase: true };
    case "acordo":
      return { aviso: "metade", proporcionais: 1, multaFgts: 0.2, saque: "Até 80% do saldo", seguro: false, dataBase: false };
    case "culpa_reciproca":
      return { aviso: "metade", proporcionais: 0.5, multaFgts: 0.2, saque: "Integral", seguro: false, dataBase: false };
    case "pedido_demissao":
    case "aposentadoria_pedido":
      return {
        aviso: "empregado_30",
        proporcionais: 1,
        multaFgts: 0,
        saque: m === "aposentadoria_pedido" ? "Integral (aposentadoria)" : "Não",
        seguro: false,
        dataBase: false,
      };
    case "justa_causa":
      return { aviso: "nenhum", proporcionais: 0, multaFgts: 0, saque: "Não", seguro: false, dataBase: false };
    case "termino_contrato_prazo":
      return { aviso: "nenhum", proporcionais: 1, multaFgts: 0, saque: "Integral", seguro: false, dataBase: false };
    case "antecipacao_empregador":
      return { aviso: "nenhum", proporcionais: 1, multaFgts: 0.4, saque: "Integral", seguro: true, dataBase: false };
    case "antecipacao_empregado":
      return { aviso: "nenhum", proporcionais: 1, multaFgts: 0, saque: "Não", seguro: false, dataBase: false };
    case "falecimento":
      return { aviso: "nenhum", proporcionais: 1, multaFgts: 0, saque: "Integral, pelos dependentes", seguro: false, dataBase: false };
  }
}

/** Dias de férias conforme faltas injustificadas (art. 130 da CLT). */
export function diasFeriasPorFaltas(faltas: number): number {
  if (faltas <= 5) return 30;
  if (faltas <= 14) return 24;
  if (faltas <= 23) return 18;
  if (faltas <= 32) return 12;
  return 0;
}

export function calcularRescisao(e: EntradaRescisao): ResultadoRescisao {
  const alertas: Alerta[] = [];
  const verbas: Verba[] = [];
  const add = (v: Omit<Verba, "valor"> & { valor: number }) => {
    const valor = r2(v.valor);
    if (valor > 0) verbas.push({ ...v, valor });
  };

  // Contrato a prazo com cláusula assecuratória segue as regras do prazo indeterminado (art. 481).
  let modalidade = e.modalidade;
  if (e.clausulaAssecuratoria && modalidade === "antecipacao_empregador") modalidade = "sem_justa_causa";
  if (e.clausulaAssecuratoria && modalidade === "antecipacao_empregado") modalidade = "pedido_demissao";
  const R = regras(modalidade);

  const admRegistro = parse(e.dataAdmissao);
  // Com trabalho sem registro, o contrato começa no primeiro dia real de trabalho.
  const inicioReal = e.semRegistro?.dataInicioReal ? parse(e.semRegistro.dataInicioReal) : undefined;
  if (inicioReal && inicioReal >= admRegistro)
    throw new Error("O início real do trabalho deve ser anterior à data de registro.");
  const adm = inicioReal ?? admRegistro;
  const cct = buscarConvencao(e.convencaoId);
  const afast = parse(e.dataAfastamento);
  if (afast < adm) throw new Error("A data de afastamento é anterior à admissão.");

  const rem = r2(e.salarioBase + (e.mediaVariaveis ?? 0) + (e.adicionaisFixos ?? 0));
  const diaria = rem / 30;
  const anos = anosCompletos(adm, afast);

  // ---------- Aviso prévio ----------
  const anosNoAviso = e.aviso === "trabalhado" ? anosCompletos(adm, addDias(afast, -30)) : anos;
  let diasAviso = 0;
  let diasIndenizados = 0; // dias pagos como aviso indenizado
  let diasProjecao = 0; // dias que projetam o contrato
  let valorAvisoIndenizado = 0;
  let descontoAviso = 0;

  if (R.aviso === "proporcional" || R.aviso === "metade") {
    diasAviso = Math.min(90, 30 + 3 * anosNoAviso);
    const fator = R.aviso === "metade" ? 0.5 : 1;
    if (e.aviso === "trabalhado") {
      // Os 30 dias foram trabalhados; o acréscimo da Lei 12.506 é indenizado.
      diasIndenizados = (diasAviso - 30) * fator;
    } else {
      diasIndenizados = diasAviso * fator;
    }
    diasProjecao = Math.floor(diasIndenizados);
    valorAvisoIndenizado = diaria * diasIndenizados;
  } else if (R.aviso === "empregado_30") {
    diasAviso = 30;
    if (e.aviso === "nao_cumprido") descontoAviso = diaria * 30;
  }

  const projetada = addDias(afast, diasProjecao);

  // ---------- Saldo de salário ----------
  const ultimoDia = ultimoDiaMes(afast.getUTCFullYear(), afast.getUTCMonth());
  const diaAfast = afast.getUTCDate();
  let diasSaldo = e.diasSaldoSalario ?? (diaAfast === ultimoDia ? 30 : Math.min(30, diaAfast));
  // Admissão no mesmo mês do afastamento.
  if (
    e.diasSaldoSalario === undefined &&
    adm.getUTCFullYear() === afast.getUTCFullYear() &&
    adm.getUTCMonth() === afast.getUTCMonth()
  ) {
    diasSaldo = Math.min(30, diasEntre(adm, afast) + 1);
  }
  const saldo = r2(diaria * diasSaldo);
  add({
    codigo: "50",
    descricao: "Saldo de salário",
    referencia: `${diasSaldo} dias`,
    valor: saldo,
    grupo: "provento",
    memoria: `${brl(rem)} ÷ 30 × ${diasSaldo} dias`,
  });

  if (valorAvisoIndenizado > 0) {
    add({
      codigo: "69",
      descricao: "Aviso prévio indenizado",
      referencia: `${diasIndenizados} dias`,
      valor: valorAvisoIndenizado,
      grupo: "provento",
      memoria:
        `${brl(rem)} ÷ 30 × ${diasIndenizados} dias` +
        (R.aviso === "metade" ? ` (metade de ${diasAviso} dias)` : "") +
        (e.aviso === "trabalhado" ? " (acréscimo proporcional além dos 30 dias trabalhados)" : ""),
    });
  }

  // ---------- 13º salário ----------
  let avos13Prop = 0;
  let avos13Total = 0;
  if (R.proporcionais > 0) {
    const anoAfast = afast.getUTCFullYear();
    avos13Prop = avos13NoAno(anoAfast, adm, afast);
    for (let ano = anoAfast; ano <= projetada.getUTCFullYear(); ano++) {
      avos13Total += avos13NoAno(ano, adm, projetada);
    }
  }
  const v13Prop = r2((rem / 12) * avos13Prop * R.proporcionais);
  const v13Ind = r2((rem / 12) * (avos13Total - avos13Prop) * R.proporcionais);
  const fatorTxt = R.proporcionais === 0.5 ? " × 50%" : "";
  add({
    codigo: "63",
    descricao: "13º salário proporcional",
    referencia: `${avos13Prop}/12`,
    valor: v13Prop,
    grupo: "provento",
    memoria: `${brl(rem)} ÷ 12 × ${avos13Prop} avos${fatorTxt}`,
  });
  add({
    codigo: "70",
    descricao: "13º salário sobre aviso prévio indenizado",
    referencia: `${avos13Total - avos13Prop}/12`,
    valor: v13Ind,
    grupo: "provento",
    memoria: `Avos gerados pela projeção do aviso até ${iso(projetada)}${fatorTxt}`,
  });
  const total13 = r2(v13Prop + v13Ind);

  // ---------- Férias ----------
  const vencidas = e.feriasVencidas ?? 0;
  const emDobro = Math.min(e.feriasVencidasEmDobro ?? 0, vencidas);
  const vVencidas = r2(rem * (vencidas - emDobro));
  const vDobro = r2(rem * 2 * emDobro);
  add({
    codigo: "66",
    descricao: "Férias vencidas",
    referencia: `${vencidas - emDobro} período(s)`,
    valor: vVencidas,
    grupo: "provento",
    memoria: `${brl(rem)} × ${vencidas - emDobro}`,
  });
  add({
    codigo: "66.1",
    descricao: "Férias vencidas em dobro (art. 137)",
    referencia: `${emDobro} período(s)`,
    valor: vDobro,
    grupo: "provento",
    memoria: `${brl(rem)} × 2 × ${emDobro}`,
  });

  const inicioPA = addAnos(adm, anos);
  let avosFProp = 0;
  let avosFTotal = 0;
  if (R.proporcionais > 0) {
    avosFProp = avosPorPeriodo(inicioPA, afast);
    avosFTotal = avosPorPeriodo(inicioPA, projetada);
  }
  const diasDireito = diasFeriasPorFaltas(e.faltasPeriodoAtual ?? 0);
  const fatorFaltas = diasDireito / 30;
  // Faltas reduzem só o período aquisitivo em curso (até 12 avos).
  const valorAvosFerias = (de: number, ate: number) => {
    let v = 0;
    for (let i = de; i < ate; i++) v += (rem / 12) * (i < 12 ? fatorFaltas : 1);
    return v * R.proporcionais;
  };
  const vFProp = r2(valorAvosFerias(0, avosFProp));
  const vFInd = r2(valorAvosFerias(avosFProp, avosFTotal));
  const faltasTxt = diasDireito < 30 ? ` × ${diasDireito}/30 dias (faltas)` : "";
  add({
    codigo: "65",
    descricao: "Férias proporcionais",
    referencia: `${avosFProp}/12`,
    valor: vFProp,
    grupo: "provento",
    memoria: `${brl(rem)} ÷ 12 × ${avosFProp} avos${faltasTxt}${fatorTxt}; período aquisitivo desde ${iso(inicioPA)}`,
  });
  add({
    codigo: "71",
    descricao: "Férias sobre aviso prévio indenizado",
    referencia: `${avosFTotal - avosFProp}/12`,
    valor: vFInd,
    grupo: "provento",
    memoria: `Avos gerados pela projeção do aviso até ${iso(projetada)}`,
  });
  const totalFerias = vVencidas + vDobro + vFProp + vFInd;
  add({
    codigo: "68",
    descricao: "1/3 constitucional de férias",
    referencia: "1/3",
    valor: totalFerias / 3,
    grupo: "provento",
    memoria: `${brl(r2(totalFerias))} ÷ 3`,
  });
  if (diasDireito === 0 && R.proporcionais > 0)
    alertas.push({ nivel: "info", mensagem: "Mais de 32 faltas no período: o empregado perde as férias proporcionais (art. 130)." });

  // ---------- Indenização art. 479 / desconto art. 480 ----------
  let desconto480 = 0;
  if ((modalidade === "antecipacao_empregador" || modalidade === "antecipacao_empregado") && e.dataFimContrato) {
    const fim = parse(e.dataFimContrato);
    const restantes = Math.max(0, diasEntre(afast, fim));
    const valor = (diaria * restantes) / 2;
    if (modalidade === "antecipacao_empregador") {
      add({
        codigo: "52",
        descricao: "Indenização art. 479 da CLT",
        referencia: `${restantes} dias restantes`,
        valor,
        grupo: "provento",
        memoria: `${brl(rem)} ÷ 30 × ${restantes} dias ÷ 2`,
      });
    } else if (e.cobrarIndenizacao480) {
      desconto480 = r2(valor);
    }
  } else if (modalidade === "antecipacao_empregador" || modalidade === "antecipacao_empregado") {
    alertas.push({ nivel: "atencao", mensagem: "Informe a data prevista de fim do contrato para calcular a indenização dos arts. 479/480." });
  }

  // ---------- Indenização da data-base (Lei 7.238/1984, art. 9º) ----------
  const mesDataBase = e.mesDataBase ?? cct?.mesDataBase;
  if (R.dataBase && mesDataBase && mesDataBase >= 1 && mesDataBase <= 12) {
    for (const ano of [projetada.getUTCFullYear(), projetada.getUTCFullYear() + 1]) {
      const db = new Date(Date.UTC(ano, mesDataBase - 1, 1));
      const inicioJanela = addDias(db, -30);
      if (projetada >= inicioJanela && projetada < db) {
        add({
          codigo: "95",
          descricao: "Indenização adicional (Lei 7.238/84, art. 9º)",
          referencia: "1 salário",
          valor: rem,
          grupo: "provento",
          memoria: `Saída projetada em ${iso(projetada)}, nos 30 dias antes da data-base ${iso(db)}`,
        });
        break;
      }
      if (afast < db && projetada >= db) {
        alertas.push({
          nivel: "atencao",
          mensagem: `A projeção do aviso passa da data-base (${iso(db)}): as verbas devem usar o salário reajustado (Súmula 314 TST).`,
        });
        break;
      }
    }
  }

  // ---------- Convenção coletiva ----------
  const estabilidadesCct: Estabilidade[] = [];
  if (cct) {
    if (cct.pisoMensal && rem < cct.pisoMensal)
      alertas.push({ nivel: "atencao", mensagem: `Remuneração abaixo do piso da convenção (${brl(cct.pisoMensal)}). As verbas devem usar o piso, e a diferença salarial do período pode ser cobrada.` });
    const fimAviso = e.aviso === "trabalhado" ? afast : projetada;
    for (const g of cct.estabilidadesGerais ?? []) {
      const ini = parse(g.periodo.inicio);
      const fim = parse(g.periodo.fim);
      if (afast <= fim && fimAviso >= ini) estabilidadesCct.push({ tipo: "outra", ate: g.periodo.fim, descricao: `garantia geral da convenção, ${g.clausula}` });
    }
    if (cct.preAposentadoria && e.dataAposentadoriaPrevista) {
      const apos = parse(e.dataAposentadoriaPrevista);
      const inicioGarantia = addMeses(apos, -cct.preAposentadoria.mesesAntes);
      const anosCasa = anosCompletos(adm, afast);
      if (afast < apos && fimAviso >= inicioGarantia && anosCasa >= cct.preAposentadoria.anosMinimosNaEmpresa)
        estabilidadesCct.push({ tipo: "pre_aposentadoria", ate: e.dataAposentadoriaPrevista, descricao: `pré-aposentadoria, ${cct.preAposentadoria.clausula}` });
    }
    const ind = cct.indenizacaoSemestre;
    if (ind && modalidade === "sem_justa_causa") {
      const isento = ind.isentoSeAvisoVenceAte && fimAviso <= parse(ind.isentoSeAvisoVenceAte);
      const sem = ind.semestres.find((x) => fimAviso >= parse(x.inicio) && fimAviso <= parse(x.fim));
      if (sem && !isento) {
        const meses = avosPorPeriodo(addDias(fimAviso, 1), parse(sem.fim));
        add({
          codigo: "CCT1",
          descricao: `Indenização da convenção: dispensa no semestre letivo (${ind.clausula})`,
          referencia: `${meses} mês(es)`,
          valor: rem * ind.fracaoPorMes * meses,
          grupo: "provento",
          memoria: `${brl(rem)} × ${Math.round(ind.fracaoPorMes * 100)}% × ${meses} meses que faltavam no semestre (até ${sem.fim})`,
        });
      } else if (!sem) {
        const anoTem = ind.semestres.some((x) => x.inicio.slice(0, 4) === iso(fimAviso).slice(0, 4));
        if (!anoTem)
          alertas.push({ nivel: "atencao", mensagem: `A convenção cadastrada só traz o calendário letivo de ${ind.semestres[0].inicio.slice(0, 4)}. Confira na convenção vigente se a dispensa cai dentro do semestre letivo (${ind.clausula}).` });
      }
    }
    if (cct.abonoAposentadoPedido && modalidade === "aposentadoria_pedido" && cct.pisoMensal) {
      add({
        codigo: "CCT2",
        descricao: `Abono ao aposentado que pede demissão (${cct.abonoAposentadoPedido.clausula})`,
        referencia: `${cct.abonoAposentadoPedido.pisos} pisos`,
        valor: cct.pisoMensal * cct.abonoAposentadoPedido.pisos,
        grupo: "provento",
        memoria: `${cct.abonoAposentadoPedido.pisos} × piso de ${brl(cct.pisoMensal)}; depende de o pedido ser aceito pela escola`,
      });
    }
    const hoje = afast;
    if (hoje < parse(cct.vigencia.inicio) || hoje > parse(cct.vigencia.fim))
      alertas.push({ nivel: "atencao", mensagem: `A data de afastamento está fora da vigência da convenção cadastrada (${cct.vigencia.inicio} a ${cct.vigencia.fim}). Confira a convenção do período.` });
    for (const o of cct.observacoes) alertas.push({ nivel: "info", mensagem: `Convenção: ${o}` });
  }

  // ---------- Período sem registro ----------
  let mesesSemRegistro = 0;
  let decimoAnterior = 0;
  if (inicioReal) {
    const fimSemRegistro = addDias(admRegistro, -1);
    mesesSemRegistro = avosPorPeriodo(inicioReal, fimSemRegistro);
    if (!e.semRegistro?.decimoTerceiroPago) {
      for (let ano = inicioReal.getUTCFullYear(); ano < afast.getUTCFullYear(); ano++) {
        const avos = avos13NoAno(ano, inicioReal, fimSemRegistro);
        if (avos === 0) continue;
        const v = r2((rem / 12) * avos);
        decimoAnterior += v;
        add({
          codigo: `13A-${ano}`,
          descricao: `13º salário de ${ano} não pago (período sem registro)`,
          referencia: `${avos}/12`,
          valor: v,
          grupo: "provento",
          memoria: `${brl(rem)} ÷ 12 × ${avos} avos de ${ano}, pela remuneração atual. INSS e IR desta competência são recolhidos à parte.`,
        });
      }
    }
    alertas.push({
      nivel: "critico",
      mensagem: `Período sem registro de ${iso(inicioReal)} a ${iso(fimSemRegistro)} (${mesesSemRegistro} meses). O tempo conta para aviso, férias e 13º. A empresa deve registrar a data real no eSocial, depositar o FGTS e recolher o INSS em atraso, com juros e multa. Multa administrativa: art. 47 da CLT.`,
    });
  }

  // ---------- Salário-família ----------
  if ((e.filhosSalarioFamilia ?? 0) > 0 && rem <= SALARIO_FAMILIA.limiteRemuneracao) {
    add({
      codigo: "SF",
      descricao: "Salário-família",
      referencia: `${e.filhosSalarioFamilia} filho(s)`,
      valor: (SALARIO_FAMILIA.cota * (e.filhosSalarioFamilia ?? 0) * diasSaldo) / 30,
      grupo: "provento",
      memoria: `${brl(SALARIO_FAMILIA.cota)} × ${e.filhosSalarioFamilia} × ${diasSaldo}/30`,
    });
  }

  const proventos = r2(verbas.filter((v) => v.grupo === "provento").reduce((s, v) => s + v.valor, 0));

  // ---------- Descontos ----------
  const dependentes = e.dependentesIrrf ?? 0;
  const pensao = e.pensaoAlimenticia ?? 0;
  const inssSaldo = calcularInss(saldo);
  const inss13 = calcularInss(total13);
  add({
    codigo: "112.1",
    descricao: "INSS sobre salário",
    referencia: "tabela progressiva",
    valor: inssSaldo,
    grupo: "desconto",
    memoria: `Tabela 2026 sobre ${brl(saldo)}`,
  });
  add({
    codigo: "112.2",
    descricao: "INSS sobre 13º salário",
    referencia: "tabela progressiva",
    valor: inss13,
    grupo: "desconto",
    memoria: `Tabela 2026 sobre ${brl(total13)}`,
  });
  const irSaldo = calcularIrrf(saldo, inssSaldo, dependentes, pensao, true);
  const ir13 = calcularIrrf(total13, inss13, dependentes, 0, false);
  add({
    codigo: "114.1",
    descricao: "IRRF sobre salário",
    referencia: irSaldo.metodo,
    valor: irSaldo.devido,
    grupo: "desconto",
    memoria: `Base ${brl(irSaldo.base)}; imposto ${brl(irSaldo.imposto)} − redução Lei 15.270 ${brl(irSaldo.reducao)}`,
  });
  add({
    codigo: "114.2",
    descricao: "IRRF sobre 13º salário",
    referencia: "tributação exclusiva",
    valor: ir13.devido,
    grupo: "desconto",
    memoria: `Base ${brl(ir13.base)}; imposto ${brl(ir13.imposto)} − redução Lei 15.270 ${brl(ir13.reducao)}`,
  });
  add({
    codigo: "115",
    descricao: "Adiantamento de 13º salário",
    referencia: "",
    valor: e.decimoTerceiroAdiantado ?? 0,
    grupo: "desconto",
    memoria: "1ª parcela já paga",
  });
  add({
    codigo: "103",
    descricao: "Aviso prévio não cumprido",
    referencia: "30 dias",
    valor: descontoAviso,
    grupo: "desconto",
    memoria: `${brl(rem)} ÷ 30 × 30 dias (art. 487, §2º)`,
  });
  add({
    codigo: "104",
    descricao: "Indenização art. 480 da CLT",
    referencia: "",
    valor: desconto480,
    grupo: "desconto",
    memoria: "Metade da remuneração dos dias que faltavam, limitada ao prejuízo da empresa",
  });
  add({ codigo: "PA", descricao: "Pensão alimentícia", referencia: "", valor: pensao, grupo: "desconto", memoria: "Conforme decisão judicial" });
  add({ codigo: "VT", descricao: "Vale-transporte", referencia: "", valor: e.valeTransporteDesconto ?? 0, grupo: "desconto", memoria: "Até 6% do salário base, proporcional" });
  add({ codigo: "AD", descricao: "Adiantamentos", referencia: "", valor: e.adiantamentos ?? 0, grupo: "desconto", memoria: "Valores já recebidos" });
  add({ codigo: "OD", descricao: "Outros descontos", referencia: "", valor: e.outrosDescontos ?? 0, grupo: "desconto", memoria: "Informado pelo usuário" });

  const compensacoes = descontoAviso + desconto480 + (e.adiantamentos ?? 0) + (e.outrosDescontos ?? 0);
  if (compensacoes > rem)
    alertas.push({
      nivel: "atencao",
      mensagem: `Compensações somam ${brl(r2(compensacoes))}, acima de 1 remuneração (${brl(rem)}). O art. 477, §5º, limita a compensação a esse valor.`,
    });

  // Consignado: até o percentual de garantia das verbas líquidas.
  if ((e.consignadoSaldoDevedor ?? 0) > 0) {
    const parcial = verbas.filter((v) => v.grupo === "desconto").reduce((s, v) => s + v.valor, 0);
    const pct = e.consignadoPercentual ?? 0.35;
    const limite = Math.max(0, (proventos - parcial) * pct);
    const valor = Math.min(e.consignadoSaldoDevedor ?? 0, limite);
    add({
      codigo: "CG",
      descricao: "Empréstimo consignado",
      referencia: `${Math.round(pct * 100)}% das verbas`,
      valor,
      grupo: "desconto",
      memoria: `Menor entre saldo devedor ${brl(e.consignadoSaldoDevedor ?? 0)} e ${Math.round(pct * 100)}% das verbas líquidas`,
    });
    if ((e.consignadoSaldoDevedor ?? 0) > limite)
      alertas.push({ nivel: "info", mensagem: "Saldo do consignado maior que o limite: o restante pode ser cobrado do FGTS dado em garantia, conforme o contrato." });
  }

  const descontos = r2(verbas.filter((v) => v.grupo === "desconto").reduce((s, v) => s + v.valor, 0));
  const liquido = r2(proventos - descontos);
  if (liquido < 0) alertas.push({ nivel: "atencao", mensagem: "Os descontos superam os proventos: o líquido ficou negativo." });

  // ---------- FGTS ----------
  const aliquotaFgts = e.categoria === "aprendiz" ? 0.02 : 0.08;
  const baseFgts = saldo + valorAvisoIndenizado + total13;
  const depositoRescisao = r2(baseFgts * aliquotaFgts);
  const fgtsAtrasado = r2((rem * mesesSemRegistro + decimoAnterior) * aliquotaFgts);
  const baseMulta = r2((e.saldoFgtsRescisorio ?? 0) + depositoRescisao + fgtsAtrasado);
  let percentualMulta = R.multaFgts;
  if (e.categoria === "domestico") percentualMulta = 0;
  const multa = r2(baseMulta * percentualMulta);
  if (percentualMulta > 0 && !e.saldoFgtsRescisorio)
    alertas.push({ nivel: "atencao", mensagem: "Informe o saldo do FGTS para fins rescisórios (extrato) para a multa sair correta." });

  // ---------- Seguro-desemprego ----------
  const seguro = { elegivel: false, parcelas: 0, valorParcela: 0, total: 0, motivo: undefined as string | undefined };
  if (R.seguro) {
    if (e.categoria === "domestico") {
      const meses = e.seguro?.mesesTrabalhados36 ?? mesesCompletos(adm, afast);
      if (meses >= 15) {
        Object.assign(seguro, { elegivel: true, parcelas: 3, valorParcela: SALARIO_MINIMO, total: r2(3 * SALARIO_MINIMO) });
      } else seguro.motivo = "Doméstico precisa de 15 meses trabalhados nos últimos 24.";
    } else {
      const meses = e.seguro?.mesesTrabalhados36 ?? Math.min(36, mesesCompletos(adm, afast));
      const p = parcelasSeguro(e.seguro?.solicitacao ?? 1, meses);
      const vp = valorParcelaSeguro(e.seguro?.mediaUltimos3 ?? rem);
      if (p.parcelas > 0) Object.assign(seguro, { elegivel: true, parcelas: p.parcelas, valorParcela: vp, total: r2(p.parcelas * vp) });
      else seguro.motivo = p.motivo;
    }
  } else {
    seguro.motivo = "Esta modalidade não dá direito ao seguro-desemprego.";
  }

  // ---------- Estabilidades ----------
  let indenizacaoEstabilidade = 0;
  const dispensaPelaEmpresa = ["sem_justa_causa", "acordo", "antecipacao_empregador", "termino_contrato_prazo"].includes(modalidade);
  for (const est of [...(e.estabilidades ?? []), ...estabilidadesCct]) {
    const ate = parse(est.ate);
    if (ate <= afast) continue;
    const meses = diasEntre(afast, ate) / 30;
    const salarios = rem * meses;
    const reflexos = salarios / 12 + (salarios / 12) * (4 / 3); // 13º + férias com 1/3
    const fgts = (salarios + salarios / 12) * 0.08;
    const valor = r2(salarios + reflexos + fgts);
    if (dispensaPelaEmpresa) {
      indenizacaoEstabilidade += valor;
      alertas.push({
        nivel: "critico",
        mensagem: `Empregado com estabilidade (${est.descricao ?? est.tipo.replace(/_/g, " ")}) até ${est.ate}. Dispensar agora pode gerar reintegração ou indenização estimada de ${brl(valor)} (${meses.toFixed(1)} meses de salário com reflexos e FGTS).`,
      });
    } else {
      alertas.push({ nivel: "info", mensagem: `Estabilidade (${est.descricao ?? est.tipo.replace(/_/g, " ")}) até ${est.ate} não impede esta modalidade, mas guarde provas e documentos.` });
    }
  }

  // ---------- Custo para a empresa ----------
  const regime = e.empresa?.regime ?? "lucro_presumido_real";
  const rat = e.empresa?.ratFap ?? 0.02;
  const terceiros = e.empresa?.terceiros ?? 0.058;
  const aliquotaPatronal =
    regime === "lucro_presumido_real" ? 0.2 + rat + terceiros : regime === "simples_anexo_iv" ? 0.2 + rat : regime === "domestico" ? 0.088 : 0;
  const inssPatronal = r2((saldo + total13) * aliquotaPatronal);
  let inssAtrasado = 0;
  let multaAdministrativa = 0;
  if (inicioReal) {
    const baseAtraso = rem * mesesSemRegistro + decimoAnterior;
    inssAtrasado = r2(baseAtraso * aliquotaPatronal + calcularInss(rem) * mesesSemRegistro);
    multaAdministrativa = e.porteEmpresa === "me_epp" ? 800 : 3000;
  }
  const passivoSemRegistro = r2(fgtsAtrasado + inssAtrasado);
  const custoTotal = r2(proventos + depositoRescisao + multa + inssPatronal + passivoSemRegistro);

  // ---------- Alertas gerais ----------
  if (modalidade === "justa_causa")
    alertas.push({ nivel: "atencao", mensagem: "Justa causa exige prova, imediatidade e proporcionalidade. Se for revertida na Justiça, vira dispensa sem justa causa com multa de 40%." });
  if (e.categoria === "domestico")
    alertas.push({ nivel: "info", mensagem: "Doméstico: não há multa de 40%. Na dispensa sem justa causa o empregado saca os 3,2% depositados mensalmente; em pedido de demissão ou justa causa o valor volta ao empregador." });
  if (e.categoria === "intermitente")
    alertas.push({ nivel: "atencao", mensagem: "Intermitente: use como remuneração a média recebida no contrato. Confira a regra vigente antes de pagar." });
  if (e.categoria === "aprendiz" && modalidade !== "termino_contrato_prazo")
    alertas.push({ nivel: "atencao", mensagem: "Aprendiz: a rescisão antecipada só é livre nas hipóteses do art. 433 (desempenho insuficiente, falta grave, ausência à escola ou a pedido). Fora delas, aplique o art. 479." });
  if (modalidade === "falecimento")
    alertas.push({ nivel: "info", mensagem: "Pague aos dependentes habilitados no INSS ou aos sucessores com alvará judicial (Lei 6.858/1980)." });
  if (modalidade === "rescisao_indireta" || modalidade === "culpa_reciproca")
    alertas.push({ nivel: "info", mensagem: "Esta modalidade normalmente é reconhecida pela Justiça do Trabalho; o cálculo é uma estimativa." });
  alertas.push({ nivel: "info", mensagem: "Confira a convenção coletiva da categoria: ela pode alterar pisos, médias, aviso prévio e estabilidades." });

  return {
    entrada: e,
    remuneracao: rem,
    diasAviso,
    diasAvisoIndenizado: diasIndenizados,
    dataProjetada: iso(projetada),
    tempoServico: { anos, meses: mesesCompletos(adm, afast) % 12 },
    verbas,
    totais: { proventos, descontos, liquido },
    fgts: { aliquota: aliquotaFgts, depositoRescisao, baseMulta, percentualMulta, multa, saque: e.categoria === "domestico" ? "Conforme modalidade" : R.saque },
    seguroDesemprego: seguro,
    custoEmpresa: {
      verbas: proventos,
      fgts: depositoRescisao,
      multaFgts: multa,
      inssPatronal,
      indenizacaoEstabilidade: r2(indenizacaoEstabilidade),
      passivoSemRegistro,
      total: custoTotal,
    },
    prazoPagamento: iso(prazoPagamento(afast, e.aviso === "trabalhado" && !!cct?.pagamentoPrimeiroDiaUtil)),
    semRegistro: inicioReal ? { meses: mesesSemRegistro, fgtsAtrasado, inssAtrasado, multaAdministrativa } : undefined,
    convencao: cct ? { id: cct.id, nome: cct.nome, fonte: cct.fonte } : undefined,
    alertas,
  };
}

/** Prazo de pagamento: 10 dias (art. 477, §6º) ou 1º dia útil após o término, se a convenção exigir. */
function prazoPagamento(afast: Date, primeiroDiaUtil: boolean): Date {
  if (!primeiroDiaUtil) return addDias(afast, 10);
  let d = addDias(afast, 1);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d = addDias(d, 1);
  return d;
}

/** Roda o mesmo empregado em várias modalidades para comparação. */
export function compararModalidades(e: EntradaRescisao, modalidades: Modalidade[]) {
  return modalidades.map((m) => {
    const aviso = m === "pedido_demissao" ? "trabalhado" : "indenizado";
    const r = calcularRescisao({ ...e, modalidade: m, aviso: e.modalidade === m ? e.aviso : aviso });
    return {
      modalidade: m,
      liquidoEmpregado: r.totais.liquido,
      saqueFgts: r.fgts.saque,
      multaFgts: r.fgts.multa,
      seguroTotal: r.seguroDesemprego.total,
      custoEmpresa: r.custoEmpresa.total,
    };
  });
}
