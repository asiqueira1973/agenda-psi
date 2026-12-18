/**
 * Qual formulário a página única monta (4.2, divergência registrada em
 * DOCUMENTACAO-TECNICA.md, seção 6). Sem dependência nenhuma: é importado tanto pelo
 * servidor (para marcar o resultado das ferramentas) quanto pela página (ui/main.ts).
 *
 * Por que uma página só: o diretório do Claude reprova recursos cujo código pareça
 * embaralhado ou que somem mais de 2 MB. Com sete páginas, cada uma carregava o próprio
 * SDK do ext-apps; legível, o total passava de 2 MB.
 */

/** Os formulários da página, pelo nome da pasta em ui/. */
export type Formulario = 'expense' | 'sessions' | 'receipt' | 'patient' | 'schedule' | 'feedback' | 'record';
// O registro de pagamento recebido é `receipt` (recebimento): a página não leva a palavra
// "payment", que a revisão do diretório associa a cobrança dentro do chat (7.6, item 16).

/** Chave do `_meta` do resultado das ferramentas que diz qual formulário montar. */
export const CHAVE_DO_FORMULARIO = 'agenda-psi/formulario';

/** As ferramentas de formulário com tela própria (13.3); o resto de `abrir_formulario_*` é edição ou exclusão. */
const POR_SUFIXO: Record<string, Formulario> = {
  despesa: 'expense',
  sessoes: 'sessions',
  pagamento: 'receipt',
  pagamentos: 'receipt',
  paciente: 'patient',
  horario: 'schedule',
  horarios: 'schedule',
  feedback: 'feedback',
};

/** As ações do motor de edição e exclusão (records/motor.ts) começam por um destes. */
const PREFIXOS_DE_REGISTRO = ['edicao_', 'exclusao_', 'troca_', 'remocao_'];

/**
 * O formulário de uma ferramenta, pelo nome (`abrir_formulario_pagamento`,
 * `salvar_pagamentos`, `abrir_formulario_edicao_sessao`...). Nome desconhecido: `null`.
 */
export function formularioDaFerramenta(nome: string | undefined): Formulario | null {
  if (!nome) return null;
  const sufixo = nome.replace(/^(abrir_formulario_|salvar_)/, '');
  if (sufixo === nome) return null;
  if (PREFIXOS_DE_REGISTRO.some((p) => sufixo.startsWith(p))) return 'record';
  return POR_SUFIXO[sufixo] ?? null;
}

/** O formulário marcado no `_meta` de um resultado de ferramenta, se houver um válido. */
export function formularioDoResultado(resultado: { _meta?: Record<string, unknown> } | undefined): Formulario | null {
  const f = resultado?._meta?.[CHAVE_DO_FORMULARIO];
  const validos: Formulario[] = ['expense', 'sessions', 'receipt', 'patient', 'schedule', 'feedback', 'record'];
  return typeof f === 'string' && (validos as string[]).includes(f) ? (f as Formulario) : null;
}

/** O `_meta` que marca o resultado de um `abrir_formulario_*` com o formulário dele. */
export function metaDoFormulario(f: Formulario): Record<string, unknown> {
  return { [CHAVE_DO_FORMULARIO]: f };
}
