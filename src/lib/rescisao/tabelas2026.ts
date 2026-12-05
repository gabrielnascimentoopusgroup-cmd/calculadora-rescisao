/**
 * Tabelas oficiais vigentes em 2026.
 * Fontes: Portaria Interministerial MPS/MF nº 13/2026 (INSS, salário mínimo, salário-família),
 * Receita Federal / Lei 15.270/2025 (IRRF e redução), MTE (seguro-desemprego, vigência 11/01/2026).
 * Atualize este arquivo a cada ano.
 */

export const ANO_TABELAS = 2026;

export const SALARIO_MINIMO = 1621.0;

/** INSS do empregado: faixas progressivas (limite superior e alíquota). */
export const INSS_FAIXAS: { ate: number; aliquota: number }[] = [
  { ate: 1621.0, aliquota: 0.075 },
  { ate: 2902.84, aliquota: 0.09 },
  { ate: 4354.27, aliquota: 0.12 },
  { ate: 8475.55, aliquota: 0.14 },
];
export const INSS_TETO = 8475.55;

/** IRRF mensal: base até "ate", alíquota e parcela a deduzir. */
export const IRRF_FAIXAS: { ate: number; aliquota: number; deduzir: number }[] = [
  { ate: 2428.8, aliquota: 0, deduzir: 0 },
  { ate: 2826.65, aliquota: 0.075, deduzir: 182.16 },
  { ate: 3751.05, aliquota: 0.15, deduzir: 394.16 },
  { ate: 4664.68, aliquota: 0.225, deduzir: 675.49 },
  { ate: Infinity, aliquota: 0.275, deduzir: 908.73 },
];
export const IRRF_DEDUCAO_DEPENDENTE = 189.59;
export const IRRF_DESCONTO_SIMPLIFICADO = 607.2;

/** Redução mensal do IR (Lei 15.270/2025), calculada sobre o rendimento tributável bruto. */
export const IRRF_REDUCAO = {
  limiteIsencao: 5000.0,
  reducaoMaxima: 312.89,
  limiteFaixaParcial: 7350.0,
  constante: 978.62,
  fator: 0.133145,
};

export const SALARIO_FAMILIA = { cota: 67.54, limiteRemuneracao: 1980.38 };

/** Seguro-desemprego (vigência 11/01/2026). */
export const SEGURO_DESEMPREGO = {
  faixa1Ate: 2222.17,
  faixa1Fator: 0.8,
  faixa2Ate: 3703.99,
  faixa2Base: 1777.74,
  faixa2Fator: 0.5,
  teto: 2518.65,
  piso: SALARIO_MINIMO,
};
