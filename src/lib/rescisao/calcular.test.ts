import { describe, expect, it } from "vitest";
import { calcularRescisao, compararModalidades } from "./calcular";
import { avos13NoAno, avosPorPeriodo, parse } from "./datas";
import type { EntradaRescisao } from "./tipos";
import { calcularInss, calcularIrrf, r2, reducaoLei15270, valorParcelaSeguro } from "./tributos";

const valor = (r: ReturnType<typeof calcularRescisao>, codigo: string) =>
  r.verbas.find((v) => v.codigo === codigo)?.valor ?? 0;

describe("tabelas 2026", () => {
  it("INSS progressivo", () => {
    expect(calcularInss(1621)).toBe(121.58);
    expect(calcularInss(2000)).toBe(155.69);
    expect(calcularInss(3000)).toBe(248.61);
    // Teto: 121,58 + 115,37 + 174,17 + 576,98
    expect(calcularInss(20000)).toBe(calcularInss(8475.55));
  });

  it("redução da Lei 15.270 confere com o exemplo da Receita (renda de R$ 6.000)", () => {
    expect(reducaoLei15270(6000, 1000)).toBe(179.75);
    expect(reducaoLei15270(7400, 1000)).toBe(0);
  });

  it("isenção até R$ 5.000", () => {
    const ir = calcularIrrf(5000, calcularInss(5000), 0, 0);
    expect(ir.devido).toBe(0);
  });

  it("seguro-desemprego por faixa", () => {
    expect(valorParcelaSeguro(1500)).toBe(1621); // piso
    expect(valorParcelaSeguro(2100)).toBe(1680);
    expect(valorParcelaSeguro(3000)).toBeCloseTo(2166.66, 1);
    expect(valorParcelaSeguro(9000)).toBe(2518.65);
  });
});

describe("avos", () => {
  it("13º conta meses com 15 dias ou mais", () => {
    expect(avos13NoAno(2026, parse("2022-03-10"), parse("2026-11-20"))).toBe(11);
    expect(avos13NoAno(2026, parse("2022-03-10"), parse("2026-11-14"))).toBe(10);
  });
  it("férias contam a partir do aniversário da admissão", () => {
    expect(avosPorPeriodo(parse("2026-03-10"), parse("2026-11-20"))).toBe(8);
    expect(avosPorPeriodo(parse("2026-03-10"), parse("2027-01-01"))).toBe(10);
  });
});

const base: EntradaRescisao = {
  modalidade: "sem_justa_causa",
  categoria: "clt",
  dataAdmissao: "2022-03-10",
  dataAfastamento: "2026-11-20",
  aviso: "indenizado",
  salarioBase: 3000,
  saldoFgtsRescisorio: 10000,
};

describe("dispensa sem justa causa, aviso indenizado", () => {
  const r = calcularRescisao(base);
  it("aviso proporcional de 42 dias e projeção", () => {
    expect(r.diasAviso).toBe(42);
    expect(r.dataProjetada).toBe("2027-01-01");
  });
  it("verbas", () => {
    expect(valor(r, "50")).toBe(2000);
    expect(valor(r, "69")).toBe(4200);
    expect(valor(r, "63")).toBe(2750);
    expect(valor(r, "70")).toBe(250);
    expect(valor(r, "65")).toBe(2000);
    expect(valor(r, "71")).toBe(500);
    expect(valor(r, "68")).toBe(833.33);
  });
  it("descontos e líquido", () => {
    expect(valor(r, "112.1")).toBe(155.69);
    expect(valor(r, "112.2")).toBe(248.61);
    expect(valor(r, "114.2")).toBe(0);
    expect(r.totais.proventos).toBe(12533.33);
    expect(r.totais.liquido).toBe(12129.03);
  });
  it("FGTS e multa de 40%", () => {
    expect(r.fgts.depositoRescisao).toBe(736);
    expect(r.fgts.multa).toBe(4294.4);
  });
  it("seguro-desemprego: 5 parcelas", () => {
    expect(r.seguroDesemprego.parcelas).toBe(5);
  });
  it("prazo de pagamento em 10 dias", () => {
    expect(r.prazoPagamento).toBe("2026-11-30");
  });
});

describe("pedido de demissão sem cumprir aviso", () => {
  const r = calcularRescisao({
    ...base,
    modalidade: "pedido_demissao",
    aviso: "nao_cumprido",
    dataAdmissao: "2025-06-01",
    dataAfastamento: "2026-02-15",
    salarioBase: 2500,
    saldoFgtsRescisorio: 0,
  });
  it("verbas e desconto do aviso", () => {
    expect(valor(r, "50")).toBe(1250);
    expect(valor(r, "63")).toBe(416.67);
    expect(valor(r, "65")).toBe(1875);
    expect(valor(r, "68")).toBe(625);
    expect(valor(r, "103")).toBe(2500);
    expect(valor(r, "69")).toBe(0);
    expect(r.totais.liquido).toBe(1541.67);
    expect(r.fgts.multa).toBe(0);
    expect(r.seguroDesemprego.elegivel).toBe(false);
  });
});

describe("justa causa", () => {
  const r = calcularRescisao({
    ...base,
    modalidade: "justa_causa",
    aviso: "dispensado",
    dataAdmissao: "2020-01-01",
    dataAfastamento: "2026-05-10",
    salarioBase: 4000,
    feriasVencidas: 1,
  });
  it("só saldo, férias vencidas e 1/3", () => {
    expect(valor(r, "50")).toBe(1333.33);
    expect(valor(r, "66")).toBe(4000);
    expect(valor(r, "68")).toBe(1333.33);
    expect(valor(r, "63")).toBe(0);
    expect(valor(r, "65")).toBe(0);
    expect(r.totais.proventos).toBe(6666.66);
    expect(r.fgts.multa).toBe(0);
  });
});

describe("acordo (art. 484-A)", () => {
  const r = calcularRescisao({
    ...base,
    modalidade: "acordo",
    dataAdmissao: "2016-01-04",
    dataAfastamento: "2026-06-30",
    salarioBase: 5000,
  });
  it("metade do aviso e multa de 20%", () => {
    expect(r.diasAviso).toBe(60);
    expect(r.diasAvisoIndenizado).toBe(30);
    expect(valor(r, "50")).toBe(5000);
    expect(valor(r, "69")).toBe(5000);
    expect(valor(r, "63")).toBe(2500);
    expect(valor(r, "70")).toBe(416.67);
    expect(valor(r, "65")).toBe(2500);
    expect(valor(r, "71")).toBe(416.67);
    expect(r.fgts.percentualMulta).toBe(0.2);
    expect(r.seguroDesemprego.elegivel).toBe(false);
  });
});

describe("indenização da data-base", () => {
  it("devida quando a saída projetada cai nos 30 dias antes da data-base", () => {
    const r = calcularRescisao({ ...base, dataAdmissao: "2025-01-10", dataAfastamento: "2026-04-10", mesDataBase: 6 });
    expect(r.dataProjetada).toBe("2026-05-13");
    expect(valor(r, "95")).toBe(3000);
  });
  it("não devida fora da janela", () => {
    const r = calcularRescisao({ ...base, dataAdmissao: "2025-01-10", dataAfastamento: "2026-04-10", mesDataBase: 9 });
    expect(valor(r, "95")).toBe(0);
  });
});

describe("antecipação do contrato de experiência pela empresa", () => {
  it("indenização do art. 479 e multa de 40%", () => {
    const r = calcularRescisao({
      ...base,
      modalidade: "antecipacao_empregador",
      aviso: "dispensado",
      dataAdmissao: "2026-01-01",
      dataFimContrato: "2026-03-31",
      dataAfastamento: "2026-02-28",
      saldoFgtsRescisorio: 480,
    });
    expect(valor(r, "52")).toBe(1550);
    expect(valor(r, "69")).toBe(0);
    expect(r.fgts.percentualMulta).toBe(0.4);
  });
});

describe("estabilidade", () => {
  it("gestante gera alerta crítico e custo estimado", () => {
    const r = calcularRescisao({ ...base, estabilidades: [{ tipo: "gestante", ate: "2027-05-20" }] });
    expect(r.alertas.some((a) => a.nivel === "critico")).toBe(true);
    expect(r.custoEmpresa.indenizacaoEstabilidade).toBeGreaterThan(18000);
  });
});

describe("aprendiz e doméstico", () => {
  it("aprendiz recolhe FGTS de 2%", () => {
    const r = calcularRescisao({ ...base, categoria: "aprendiz", modalidade: "termino_contrato_prazo", aviso: "dispensado" });
    expect(r.fgts.aliquota).toBe(0.02);
    expect(r.fgts.multa).toBe(0);
  });
  it("doméstico não tem multa de 40% e seguro é de 1 salário mínimo", () => {
    const r = calcularRescisao({ ...base, categoria: "domestico" });
    expect(r.fgts.multa).toBe(0);
    expect(r.seguroDesemprego.valorParcela).toBe(1621);
  });
});

describe("comparação", () => {
  it("acordo custa menos para a empresa que a dispensa", () => {
    const [sjc, acordo] = compararModalidades(base, ["sem_justa_causa", "acordo"]);
    expect(acordo.custoEmpresa).toBeLessThan(sjc.custoEmpresa);
  });
});

describe("convenção: professores de escolas particulares de PE", () => {
  const prof: EntradaRescisao = { ...base, convencaoId: "pe-professores-2026", saldoFgtsRescisorio: 5000 };
  it("indenização de 50% por mês restante do semestre e garantia geral de abril a junho", () => {
    const r = calcularRescisao({ ...prof, dataAdmissao: "2024-02-01", dataAfastamento: "2027-03-01" });
    expect(r.dataProjetada).toBe("2027-04-09");
    expect(valor(r, "CCT1")).toBe(4500);
    expect(r.alertas.some((a) => a.nivel === "critico" && a.mensagem.includes("Cláusula 35"))).toBe(true);
  });
  it("sem indenização quando o aviso vence no recesso", () => {
    const r = calcularRescisao({ ...prof, dataAdmissao: "2025-01-10", dataAfastamento: "2026-12-15" });
    expect(r.dataProjetada).toBe("2027-01-17");
    expect(valor(r, "CCT1")).toBe(0);
  });
  it("aviso trabalhado: pagamento até o 1º dia útil seguinte", () => {
    const r = calcularRescisao({ ...prof, aviso: "trabalhado", dataAdmissao: "2025-01-10", dataAfastamento: "2027-03-05" });
    expect(r.prazoPagamento).toBe("2027-03-08");
  });
});

describe("convenção: auxiliares de administração escolar de PE", () => {
  const aux: EntradaRescisao = { ...base, convencaoId: "pe-auxiliares-2026", salarioBase: 1621 };
  it("alerta de salário abaixo do piso", () => {
    const r = calcularRescisao(aux);
    expect(r.alertas.some((a) => a.mensagem.includes("abaixo do piso"))).toBe(true);
  });
  it("abono de 3 pisos ao aposentado que pede demissão", () => {
    const r = calcularRescisao({ ...aux, salarioBase: 2000, modalidade: "aposentadoria_pedido", aviso: "trabalhado" });
    expect(valor(r, "CCT2")).toBe(5082.48);
  });
  it("garantia pré-aposentadoria nos 18 meses anteriores", () => {
    const r = calcularRescisao({
      ...aux,
      salarioBase: 2000,
      dataAdmissao: "2018-01-01",
      dataAfastamento: "2026-10-01",
      dataAposentadoriaPrevista: "2027-06-01",
    });
    expect(r.alertas.some((a) => a.nivel === "critico" && a.mensagem.includes("pré-aposentadoria"))).toBe(true);
  });
});

describe("trabalho sem registro", () => {
  const r = calcularRescisao({
    ...base,
    dataAdmissao: "2025-03-01",
    dataAfastamento: "2026-11-20",
    semRegistro: { dataInicioReal: "2024-03-01" },
  });
  it("conta o tempo real para o aviso", () => {
    expect(r.diasAviso).toBe(36);
  });
  it("cobra 13º dos anos sem registro", () => {
    expect(valor(r, "13A-2024")).toBe(2500);
    expect(valor(r, "13A-2025")).toBe(500);
  });
  it("calcula FGTS em atraso e soma na base da multa", () => {
    expect(r.semRegistro?.meses).toBe(12);
    expect(r.semRegistro?.fgtsAtrasado).toBe(3120);
    expect(r.fgts.baseMulta).toBe(r2(10000 + r.fgts.depositoRescisao + 3120));
    expect(r.alertas.some((a) => a.nivel === "critico")).toBe(true);
  });
});
