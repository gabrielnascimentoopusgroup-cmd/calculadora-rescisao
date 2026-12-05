/** Utilitários de data em UTC, sempre no formato ISO "AAAA-MM-DD". */

const DIA_MS = 86_400_000;

export function parse(iso: string): Date {
  const [a, m, d] = iso.split("-").map(Number);
  if (!a || !m || !d) throw new Error(`Data inválida: ${iso}`);
  return new Date(Date.UTC(a, m - 1, d));
}

export function iso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDias(d: Date, n: number): Date {
  return new Date(d.getTime() + n * DIA_MS);
}

export function diasEntre(inicio: Date, fim: Date): number {
  return Math.round((fim.getTime() - inicio.getTime()) / DIA_MS);
}

export function ultimoDiaMes(ano: number, mes0: number): number {
  return new Date(Date.UTC(ano, mes0 + 1, 0)).getUTCDate();
}

/** Soma meses mantendo o dia, limitado ao último dia do mês de destino. */
export function addMeses(d: Date, n: number): Date {
  const total = d.getUTCMonth() + n;
  const ano = d.getUTCFullYear() + Math.floor(total / 12);
  const mes0 = ((total % 12) + 12) % 12;
  const dia = Math.min(d.getUTCDate(), ultimoDiaMes(ano, mes0));
  return new Date(Date.UTC(ano, mes0, dia));
}

export function addAnos(d: Date, n: number): Date {
  return addMeses(d, n * 12);
}

/** Anos completos entre duas datas. */
export function anosCompletos(inicio: Date, fim: Date): number {
  let anos = fim.getUTCFullYear() - inicio.getUTCFullYear();
  if (addAnos(inicio, anos) > fim) anos--;
  return Math.max(0, anos);
}

/** Meses completos entre duas datas. */
export function mesesCompletos(inicio: Date, fim: Date): number {
  let meses =
    (fim.getUTCFullYear() - inicio.getUTCFullYear()) * 12 + fim.getUTCMonth() - inicio.getUTCMonth();
  if (addMeses(inicio, meses) > addDias(fim, 1)) meses--;
  return Math.max(0, meses);
}

/**
 * Avos de férias: conta períodos mensais a partir de `inicio` até `fim` (inclusive).
 * Cada mês completo, ou fração de 15 dias ou mais, vale 1/12.
 */
export function avosPorPeriodo(inicio: Date, fim: Date): number {
  if (fim < inicio) return 0;
  let avos = 0;
  for (let k = 0; ; k++) {
    const ini = addMeses(inicio, k);
    if (ini > fim) break;
    const proxIni = addMeses(inicio, k + 1);
    const fimMes = addDias(proxIni, -1);
    if (fim >= fimMes) avos++;
    else if (diasEntre(ini, fim) + 1 >= 15) avos++;
  }
  return avos;
}

/**
 * Avos de 13º de um ano civil: meses do ano com 15 dias ou mais de trabalho
 * entre `admissao` e `fim`.
 */
export function avos13NoAno(ano: number, admissao: Date, fim: Date): number {
  let avos = 0;
  for (let m = 0; m < 12; m++) {
    const ini = new Date(Date.UTC(ano, m, 1));
    const fimMes = new Date(Date.UTC(ano, m, ultimoDiaMes(ano, m)));
    const a = admissao > ini ? admissao : ini;
    const b = fim < fimMes ? fim : fimMes;
    if (b < a) continue;
    if (diasEntre(a, b) + 1 >= 15) avos++;
  }
  return avos;
}
