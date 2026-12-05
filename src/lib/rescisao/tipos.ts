export type Modalidade =
  | "sem_justa_causa"
  | "rescisao_indireta"
  | "pedido_demissao"
  | "justa_causa"
  | "acordo"
  | "culpa_reciproca"
  | "termino_contrato_prazo"
  | "antecipacao_empregador"
  | "antecipacao_empregado"
  | "falecimento"
  | "aposentadoria_pedido";

export const MODALIDADES: Record<Modalidade, string> = {
  sem_justa_causa: "Dispensa sem justa causa",
  rescisao_indireta: "Rescisão indireta (art. 483)",
  pedido_demissao: "Pedido de demissão",
  justa_causa: "Dispensa por justa causa (art. 482)",
  acordo: "Acordo entre as partes (art. 484-A)",
  culpa_reciproca: "Culpa recíproca (art. 484)",
  termino_contrato_prazo: "Término do contrato a prazo / experiência",
  antecipacao_empregador: "Antecipação do contrato a prazo pela empresa (art. 479)",
  antecipacao_empregado: "Antecipação do contrato a prazo pelo empregado (art. 480)",
  falecimento: "Falecimento do empregado",
  aposentadoria_pedido: "Aposentadoria com saída a pedido",
};

export type Categoria = "clt" | "domestico" | "aprendiz" | "intermitente";

/** Como o aviso prévio foi tratado. */
export type Aviso = "indenizado" | "trabalhado" | "dispensado" | "nao_cumprido";

export type TipoEstabilidade =
  | "gestante"
  | "acidente_trabalho"
  | "cipa"
  | "dirigente_sindical"
  | "representante_empregados"
  | "pre_aposentadoria"
  | "outra";

export interface Estabilidade {
  tipo: TipoEstabilidade;
  /** Último dia da garantia (AAAA-MM-DD). */
  ate: string;
  /** Texto que explica a origem da garantia. */
  descricao?: string;
}

export type RegimeEmpresa = "lucro_presumido_real" | "simples_anexo_iv" | "simples_demais" | "domestico";

export interface EntradaRescisao {
  modalidade: Modalidade;
  categoria: Categoria;
  /** AAAA-MM-DD */
  dataAdmissao: string;
  /** Último dia trabalhado (AAAA-MM-DD). No aviso trabalhado, é o fim do aviso. */
  dataAfastamento: string;
  /** Fim previsto do contrato a prazo / experiência / aprendizagem. */
  dataFimContrato?: string;
  /** Contrato a prazo com cláusula de rescisão antecipada (art. 481). */
  clausulaAssecuratoria?: boolean;
  aviso: Aviso;

  salarioBase: number;
  /** Média mensal de variáveis (horas extras, comissões, adicional noturno). */
  mediaVariaveis?: number;
  /** Adicionais fixos mensais (insalubridade, periculosidade). */
  adicionaisFixos?: number;
  /** Dias para saldo de salário. Padrão: dia do afastamento (30 se for o último dia do mês). */
  diasSaldoSalario?: number;

  /** Períodos de férias vencidas não gozadas. */
  feriasVencidas?: number;
  /** Quantos desses períodos já passaram do período concessivo (pagos em dobro). */
  feriasVencidasEmDobro?: number;
  /** Faltas injustificadas no período aquisitivo atual. */
  faltasPeriodoAtual?: number;
  /** Valor da 1ª parcela do 13º já paga no ano. */
  decimoTerceiroAdiantado?: number;

  dependentesIrrf?: number;
  filhosSalarioFamilia?: number;
  pensaoAlimenticia?: number;
  /** Saldo devedor do consignado, conforme consulta no Emprega Brasil. */
  consignadoSaldoDevedor?: number;
  /** Percentual de garantia sobre as verbas (padrão 35%). */
  consignadoPercentual?: number;
  valeTransporteDesconto?: number;
  adiantamentos?: number;
  outrosDescontos?: number;
  /** Cobrar do empregado a indenização do art. 480. */
  cobrarIndenizacao480?: boolean;

  /** Saldo do FGTS para fins rescisórios (extrato), sem o depósito da rescisão. */
  saldoFgtsRescisorio?: number;
  /** Mês da data-base da categoria (1 a 12). */
  mesDataBase?: number;
  estabilidades?: Estabilidade[];
  /** Perfil de convenção coletiva (ver convencoes.ts). */
  convencaoId?: string;
  /** Data em que o empregado terá direito à aposentadoria (para a garantia pré-aposentadoria). */
  dataAposentadoriaPrevista?: string;
  /** Empregado que trabalhou sem carteira assinada antes do registro. */
  semRegistro?: {
    /** Primeiro dia de trabalho real (AAAA-MM-DD), antes da data de admissão registrada. */
    dataInicioReal: string;
    /** O 13º dos anos sem registro já foi pago por fora. */
    decimoTerceiroPago?: boolean;
  };
  /** Porte da empresa, para a multa por falta de registro (art. 47 da CLT). */
  porteEmpresa?: "me_epp" | "demais";

  seguro?: {
    /** 1ª, 2ª ou 3ª+ solicitação. */
    solicitacao?: number;
    /** Média dos 3 últimos salários. Padrão: remuneração atual. */
    mediaUltimos3?: number;
    /** Meses trabalhados nos últimos 36. Padrão: tempo de casa (até 36). */
    mesesTrabalhados36?: number;
  };

  empresa?: {
    regime?: RegimeEmpresa;
    /** RAT ajustado pelo FAP, ex.: 0.02 */
    ratFap?: number;
    /** Terceiros, ex.: 0.058 */
    terceiros?: number;
  };
}

export type Grupo = "provento" | "desconto";

export interface Verba {
  codigo: string;
  descricao: string;
  referencia: string;
  valor: number;
  grupo: Grupo;
  /** Explicação do cálculo, em linguagem simples. */
  memoria: string;
}

export interface Alerta {
  nivel: "info" | "atencao" | "critico";
  mensagem: string;
}

export interface ResultadoRescisao {
  entrada: EntradaRescisao;
  remuneracao: number;
  diasAviso: number;
  diasAvisoIndenizado: number;
  dataProjetada: string;
  tempoServico: { anos: number; meses: number };
  verbas: Verba[];
  totais: { proventos: number; descontos: number; liquido: number };
  fgts: {
    aliquota: number;
    depositoRescisao: number;
    baseMulta: number;
    percentualMulta: number;
    multa: number;
    saque: string;
  };
  seguroDesemprego: {
    elegivel: boolean;
    parcelas: number;
    valorParcela: number;
    total: number;
    motivo?: string;
  };
  semRegistro?: {
    meses: number;
    fgtsAtrasado: number;
    inssAtrasado: number;
    multaAdministrativa: number;
  };
  convencao?: { id: string; nome: string; fonte: string };
  custoEmpresa: {
    verbas: number;
    fgts: number;
    multaFgts: number;
    inssPatronal: number;
    indenizacaoEstabilidade: number;
    /** FGTS e INSS em atraso do período sem registro (sem juros e multa). */
    passivoSemRegistro: number;
    total: number;
  };
  prazoPagamento: string;
  alertas: Alerta[];
}
