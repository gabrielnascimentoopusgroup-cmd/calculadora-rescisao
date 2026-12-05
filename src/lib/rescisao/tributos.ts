import {
  INSS_FAIXAS,
  IRRF_DEDUCAO_DEPENDENTE,
  IRRF_DESCONTO_SIMPLIFICADO,
  IRRF_FAIXAS,
  IRRF_REDUCAO,
  SEGURO_DESEMPREGO,
} from "./tabelas2026";

export const r2 = (v: number) => Math.round(parseFloat((v * 100).toPrecision(12))) / 100;

/** INSS progressivo do empregado, limitado ao teto. */
export function calcularInss(base: number): number {
  let total = 0;
  let anterior = 0;
  for (const f of INSS_FAIXAS) {
    if (base <= anterior) break;
    const parte = Math.min(base, f.ate) - anterior;
    total += r2(parte * f.aliquota);
    anterior = f.ate;
  }
  return r2(total);
}

function impostoTabela(base: number): number {
  if (base <= 0) return 0;
  const f = IRRF_FAIXAS.find((x) => base <= x.ate)!;
  return Math.max(0, r2(base * f.aliquota - f.deduzir));
}

/** Redução da Lei 15.270/2025 sobre o imposto, a partir do rendimento tributável bruto. */
export function reducaoLei15270(rendimentoBruto: number, imposto: number): number {
  const r = IRRF_REDUCAO;
  let reducao = 0;
  if (rendimentoBruto <= r.limiteIsencao) reducao = r.reducaoMaxima;
  else if (rendimentoBruto <= r.limiteFaixaParcial)
    reducao = r.constante - r.fator * rendimentoBruto;
  return r2(Math.max(0, Math.min(imposto, reducao)));
}

export interface ResultadoIrrf {
  base: number;
  imposto: number;
  reducao: number;
  devido: number;
  metodo: "deducoes legais" | "desconto simplificado" | "sem deducoes";
}

/**
 * IRRF mensal. Compara deduções legais (INSS, dependentes, pensão) com o desconto
 * simplificado e usa o menor imposto. `permiteSimplificado` é falso para o 13º.
 */
export function calcularIrrf(
  rendimento: number,
  inss: number,
  dependentes: number,
  pensao: number,
  permiteSimplificado = true,
): ResultadoIrrf {
  if (rendimento <= 0) return { base: 0, imposto: 0, reducao: 0, devido: 0, metodo: "sem deducoes" };
  const deducoes = inss + dependentes * IRRF_DEDUCAO_DEPENDENTE + pensao;
  const baseLegal = r2(Math.max(0, rendimento - deducoes));
  const impLegal = impostoTabela(baseLegal);
  let base = baseLegal;
  let imposto = impLegal;
  let metodo: ResultadoIrrf["metodo"] = "deducoes legais";
  if (permiteSimplificado) {
    const baseSimp = r2(Math.max(0, rendimento - IRRF_DESCONTO_SIMPLIFICADO));
    const impSimp = impostoTabela(baseSimp);
    if (impSimp < impLegal) {
      base = baseSimp;
      imposto = impSimp;
      metodo = "desconto simplificado";
    }
  }
  const reducao = reducaoLei15270(rendimento, imposto);
  return { base, imposto, reducao, devido: r2(imposto - reducao), metodo };
}

export interface ResultadoSeguro {
  elegivel: boolean;
  motivo?: string;
  parcelas: number;
  valorParcela: number;
}

/** Valor da parcela do seguro-desemprego a partir da média dos 3 últimos salários. */
export function valorParcelaSeguro(media: number): number {
  const s = SEGURO_DESEMPREGO;
  let v: number;
  if (media <= s.faixa1Ate) v = media * s.faixa1Fator;
  else if (media <= s.faixa2Ate) v = s.faixa2Base + (media - s.faixa1Ate) * s.faixa2Fator;
  else v = s.teto;
  return r2(Math.min(s.teto, Math.max(s.piso, v)));
}

/** Número de parcelas (Lei 7.998/1990, art. 4º). */
export function parcelasSeguro(solicitacao: number, mesesTrabalhados: number): { parcelas: number; motivo?: string } {
  const minimo = solicitacao <= 1 ? 12 : solicitacao === 2 ? 9 : 6;
  if (mesesTrabalhados < minimo)
    return { parcelas: 0, motivo: `Precisa de ao menos ${minimo} meses trabalhados para a ${solicitacao}ª solicitação.` };
  if (mesesTrabalhados >= 24) return { parcelas: 5 };
  if (mesesTrabalhados >= 12) return { parcelas: 4 };
  return { parcelas: 3 };
}
