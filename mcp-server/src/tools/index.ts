import type { McpServer } from '@modelcontextprotocol/server';
import { exigirAnotacoes } from './anotacoes.js';
import type { ToolContext } from './context.js';
import { registrarFallbackDespesa } from './expense/fallback.js';
import { registrarAbrirFormularioDespesa } from './expense/open-form.js';
import { registrarListarTiposDespesa } from './expense/options.js';
import { registrarSalvarDespesa } from './expense/save.js';
import { registrarLeituras } from './read/index.js';
import { registrarAcaoPagamento } from './payment/index.js';
import { registrarAcaoFeedback } from './feedback/index.js';
import { registrarRegistros } from './records/index.js';
import { registrarAcaoPaciente } from './patient/index.js';
import { registrarAcaoHorario } from './schedule/index.js';
import { registrarAcaoSessoes } from './sessions/index.js';
import { registrarBuscarPacientesOpcoes } from './shared/pacientes.js';
import { registrarRecursoDosFormularios } from './shared/recurso.js';

/**
 * Registra as ferramentas e os recursos no `McpServer` do request (13.1). Nenhuma recebe
 * `usuario_id` (P1): o usuário vem do `ctx`, montado a partir do token.
 *
 * Formulário × fallback (13.4), pelo que o cliente anunciou neste request:
 * - `sim` (tem MCP Apps): só o formulário;
 * - `nao`: só o fallback com prévia;
 * - `desconhecido` (cliente de 2025, que não repete as capacidades): só o formulário.
 *   Até 18/12/2026 eram os dois; o diretório do Claude reprovou a promessa "nada é
 *   gravado sem o clique em Salvar" com o fallback à vista (DOCUMENTACAO-TECNICA.md 7.6, item 14).
 */
export function registrarFerramentas(server: McpServer, ctx: ToolContext): void {
  // Toda ferramenta sai com título e dica de leitura/escrita (requisito do diretório).
  exigirAnotacoes(server);
  // As 9 leituras do agente (épico 4), para qualquer cliente, com ou sem UI.
  registrarLeituras(server, ctx);

  // O recurso dos formulários vai para TODO cliente (DOCUMENTACAO-TECNICA.md 7.6, item 15):
  // o `initialize` de 2025 traz `capabilities: {}`, lido como "sem UI", e sem recurso
  // registrado o servidor não anunciava `resources`; o Claude e o diretório não liam a página.
  registrarRecursoDosFormularios(server);

  if (ctx.ui !== 'nao') {
    registrarAbrirFormularioDespesa(server, ctx);
    registrarListarTiposDespesa(server, ctx);
    registrarSalvarDespesa(server, ctx);
  }
  registrarFallbackDespesa(server, ctx);

  // Épico 5: a opção de paciente é comum aos formulários de sessão, pagamento e horário.
  if (ctx.ui !== 'nao') registrarBuscarPacientesOpcoes(server, ctx);
  registrarAcaoSessoes(server, ctx);
  registrarAcaoPagamento(server, ctx);
  registrarAcaoPaciente(server, ctx);
  registrarAcaoHorario(server, ctx);
  registrarAcaoFeedback(server, ctx);
  registrarRegistros(server, ctx);
}
