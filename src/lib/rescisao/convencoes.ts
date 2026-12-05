/**
 * Regras de convenção coletiva que afetam a rescisão.
 * Cada perfil traz só o que muda o cálculo; o resto segue a CLT.
 * Confira sempre o texto registrado no Mediador (MTE) antes de usar.
 */

export interface PeriodoData {
  inicio: string; // AAAA-MM-DD
  fim: string;
}

export interface Convencao {
  id: string;
  nome: string;
  /** Sindicatos e registro, para referência. */
  partes: string;
  vigencia: PeriodoData;
  /** Mês da data-base (1 a 12). */
  mesDataBase: number;
  /** Piso mensal. Para professores, use pisoHoraAula. */
  pisoMensal?: number;
  /** Piso do salário-aula (professores), por nível. */
  pisoHoraAula?: { nivel: string; valor: number }[];
  /** Períodos em que ninguém da categoria pode ser dispensado sem justa causa. */
  estabilidadesGerais?: { periodo: PeriodoData; clausula: string }[];
  /** Garantia de emprego antes da aposentadoria. */
  preAposentadoria?: { mesesAntes: number; anosMinimosNaEmpresa: number; clausula: string };
  /** Indenização por dispensa durante o semestre letivo (professores). */
  indenizacaoSemestre?: {
    semestres: PeriodoData[];
    /** Fração da remuneração por mês não trabalhado do semestre (ex.: 0.5). */
    fracaoPorMes: number;
    /** Sem indenização quando o aviso vence até esta data. */
    isentoSeAvisoVenceAte?: string;
    clausula: string;
  };
  /** Abono quando o aposentado pede demissão (em número de pisos). */
  abonoAposentadoPedido?: { pisos: number; clausula: string };
  /** Verbas pagas até o 1º dia útil após o término quando o aviso é trabalhado. */
  pagamentoPrimeiroDiaUtil?: boolean;
  /** Avisos e lembretes da convenção mostrados ao usuário. */
  observacoes: string[];
  fonte: string;
}

export const CONVENCOES: Convencao[] = [
  {
    id: "pe-professores-2026",
    nome: "Professores – escolas particulares de PE (2026/2027)",
    partes: "SINEPE/PE × SINPRO-PE, registro PE000687/2026",
    vigencia: { inicio: "2026-04-01", fim: "2027-03-31" },
    mesDataBase: 4,
    pisoHoraAula: [
      { nivel: "Nível I – Educação Infantil e Fundamental 1º ao 5º ano", valor: 13.8 },
      { nivel: "Nível II – Fundamental 6º ao 9º ano e Ensino Médio", valor: 15.6 },
    ],
    estabilidadesGerais: [{ periodo: { inicio: "2027-04-01", fim: "2027-06-30" }, clausula: "Cláusula 35" }],
    preAposentadoria: { mesesAntes: 18, anosMinimosNaEmpresa: 5, clausula: "Cláusula 36" },
    indenizacaoSemestre: {
      semestres: [
        { inicio: "2027-01-25", fim: "2027-06-30" },
        { inicio: "2027-08-02", fim: "2027-12-30" },
      ],
      fracaoPorMes: 0.5,
      isentoSeAvisoVenceAte: "2027-02-12",
      clausula: "Cláusula 21",
    },
    pagamentoPrimeiroDiaUtil: true,
    observacoes: [
      "Salário mensal = 5,25 × aulas semanais × salário-aula (4,5 semanas + 1/6 de DSR), mais adicionais de 5% (pesquisa e preparação) e 3,5% (atividades pedagógicas) quando pagos (cláusulas 9 e 10).",
      "Aviso prévio de dispensa sem justa causa deve ser dado até 20 de dezembro (cláusula 22).",
      "Redução de carga horária deve ser comunicada por escrito até 12/01/2027; redução por turma extinta gera indenização própria (cláusulas 23 e 48).",
      "Homologação preferencialmente no SINPRO-PE (cláusula 23).",
      "Gestante: garantia do 1º mês de gravidez até 6 meses após o parto (cláusula 33), um mês a mais que a CLT.",
    ],
    fonte: "https://convencoes.bond.com.br/cct/sinpro-pe-pe-cct-2026-2027",
  },
  {
    id: "pe-auxiliares-2026",
    nome: "Auxiliares de administração escolar – escolas particulares de PE (2026/2027)",
    partes: "SINEPE/PE × SINTEEPE, registro PE000646/2026",
    vigencia: { inicio: "2026-04-01", fim: "2027-03-31" },
    mesDataBase: 4,
    pisoMensal: 1694.16,
    estabilidadesGerais: [{ periodo: { inicio: "2026-04-01", fim: "2026-06-30" }, clausula: "Cláusula 27" }],
    preAposentadoria: { mesesAntes: 18, anosMinimosNaEmpresa: 5, clausula: "Cláusula 29" },
    abonoAposentadoPedido: { pisos: 3, clausula: "Cláusula 9" },
    observacoes: [
      "Piso de R$ 1.694,16 até dez/2026; de jan a mar/2027, novo salário mínimo + R$ 8,00 (cláusula 3).",
      "Homologação no sindicato para quem tem mais de 12 meses de casa, mediante requerimento da escola (cláusula 17).",
      "Gestante: garantia até 6 meses após o parto (cláusula 28).",
      "Horas extras com adicional de 80% e adicional noturno de 50% entram nas médias (cláusulas 10 e 37).",
      "Readmissão em até 1 ano na mesma função dispensa novo contrato de experiência (cláusula 20).",
    ],
    fonte: "https://www.sinteepe.org.br/arquivos/acordos/335747530133CCT%202026-2027%20SINTEEPE%20-%20EDUC%20BASICA%20-%2009-07-2026%20REGIST%20PE0006462026.pdf",
  },
];

export function buscarConvencao(id?: string): Convencao | undefined {
  return CONVENCOES.find((c) => c.id === id);
}

/** Salário mensal do professor a partir do salário-aula. */
export function salarioProfessor(salarioAula: number, aulasSemanais: number, adicionaisPercentual = 0): number {
  const base = 5.25 * aulasSemanais * salarioAula;
  return Math.round(base * (1 + adicionaisPercentual) * 100) / 100;
}
