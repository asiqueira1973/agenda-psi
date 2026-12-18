import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { suporteAUi } from '../src/client-capabilities.js';
import { lerConfig } from '../src/config.js';
import { eventos } from '../src/events.js';
import { formatarData, formatarDinheiro } from '../src/rules/format.js';
import { createHash } from 'node:crypto';
import { FORMULARIOS_HTML } from '../src/ui/generated.js';
import { DESPESA_RESOURCE_URI } from '../src/tools/expense/resource-uri.js';
import { FORMULARIOS_RESOURCE_URI } from '../src/tools/shared/recurso.js';
import { PAGAMENTO_RESOURCE_URI } from '../src/tools/payment/index.js';
import { REGISTRO_RESOURCE_URI } from '../src/tools/records/motor.js';
import { formularioDaFerramenta, formularioDoResultado, metaDoFormulario } from '../src/tools/shared/formularios.js';

describe('eventos (21, pegadinha 5)', () => {
  const doApp = readFileSync(new URL('../../app/src/lib/analytics/events.ts', import.meta.url), 'utf8');
  it('cada nome é idêntico, byte a byte, ao do app', () => {
    for (const [chave, nome] of Object.entries(eventos)) expect(doApp).toContain(`${chave}: '${nome}',`);
  });
});

describe('formatação como o app (11.3 do app)', () => {
  it('dinheiro', () => {
    expect(formatarDinheiro(1450)).toBe('R$ 1.450');
    expect(formatarDinheiro(1234567)).toBe('R$ 1.234.567');
    expect(formatarDinheiro(200)).toBe('R$ 200');
    expect(formatarDinheiro(null)).toBe('R$ 0');
  });
  it('data com zero à esquerda, sem passar por Date', () => {
    expect(formatarData('2026-03-05')).toBe('05/03/2026');
    expect(formatarData(null)).toBe('—');
  });
});

describe('suporte a MCP Apps pelo request (13.4)', () => {
  const caps = (c: unknown) => ({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: { _meta: { 'io.modelcontextprotocol/clientCapabilities': c } } });
  it('2026-07-28 com a extensão de UI → sim', () => {
    expect(suporteAUi(caps({ extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } } }))).toBe('sim');
  });
  it('2026-07-28 sem a extensão → nao', () => {
    expect(suporteAUi(caps({ extensions: {} }))).toBe('nao');
  });
  it('2025, sem capacidades no request → desconhecido', () => {
    expect(suporteAUi({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} })).toBe('desconhecido');
    expect(suporteAUi(undefined)).toBe('desconhecido');
  });
  it('initialize de 2025 com UI → sim', () => {
    expect(suporteAUi({ method: 'initialize', params: { capabilities: { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } } } } })).toBe('sim');
  });
});

describe('configuração do segredo da prévia', () => {
  const base = { SUPABASE_URL: 'https://e.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'x', MCP_PUBLIC_URL: 'https://m/mcp' };
  it('obrigatório e com 32+ caracteres', () => {
    expect(() => lerConfig(base)).toThrow(/MCP_PREVIEW_SECRET/);
    expect(() => lerConfig({ ...base, MCP_PREVIEW_SECRET: 'curto' })).toThrow(/32/);
  });
  it('analytics só com chave', () => {
    const s = { ...base, MCP_PREVIEW_SECRET: 'x'.repeat(32) };
    expect(lerConfig(s).analytics).toBeNull();
    expect(lerConfig({ ...s, VISAODEPRODUTO_KEY: 'k' }).analytics?.url).toBe('https://api.visaodeproduto.com.br/functions/v1/ingest');
  });
});

describe('HTML do formulário embutido (4.2, 17)', () => {
  it('existe, é um arquivo único e cabe no teto', () => {
    // A marcação dos formulários vai dentro do código da página (ui/main.ts).
    expect(FORMULARIOS_HTML).toMatch(/<form id=\\?"form\\?"/);
    expect(FORMULARIOS_HTML).not.toMatch(/<script[^>]+src=/);
    expect(Buffer.byteLength(FORMULARIOS_HTML)).toBeLessThan(1536 * 1024);
  });
  it('[hidden] vence o display das classes: erro escondido não pode aparecer (defeito visto no basic-host)', () => {
    // `.carregar-erro { display: flex }` sobrepunha o atributo hidden, e a mensagem de
    // erro ao carregar aparecia com as opções já carregadas.
    expect(FORMULARIOS_HTML).toMatch(/\[hidden\]\s*\{\s*display:\s*none\s*!important;?\s*\}/);
  });
});

describe('endereço do formulário versionado (épico 3)', () => {
  it('o hash no endereço é o do HTML embutido: mudou a tela, muda o endereço', () => {
    const hash = createHash('sha256').update(FORMULARIOS_HTML).digest('hex').slice(0, 12);
    expect(FORMULARIOS_RESOURCE_URI).toBe(`ui://agenda-psi/formularios-${hash}.html`);
  });
});

describe('página única dos formulários (4.2, divergência de 18/12/2026)', () => {
  it('todas as ferramentas de formulário apontam para o mesmo recurso', () => {
    expect(new Set([DESPESA_RESOURCE_URI, PAGAMENTO_RESOURCE_URI, REGISTRO_RESOURCE_URI, FORMULARIOS_RESOURCE_URI]).size).toBe(1);
  });
  it('abaixo dos limites do diretório (2048 KB) e com o teto da seção 17 (1,5 MB)', () => {
    expect(Buffer.byteLength(FORMULARIOS_HTML)).toBeLessThan(1536 * 1024);
  });
  it('nada que pareça pagamento ou cartão no código da página (7.6, item 16)', () => {
    expect(FORMULARIOS_HTML).not.toMatch(/payment|credit|\bcard|checkout|stripe|\bcvv\b/i);
    expect(FORMULARIOS_HTML).not.toMatch(/^\s*\/\/ (?:src|ui|node_modules)\//m);
  });
  it('código legível: nenhuma linha gigante de código minificado', () => {
    const maior = Math.max(...FORMULARIOS_HTML.split('\n').map((l) => l.length));
    expect(maior).toBeLessThan(20_000);
  });
  it('cada ferramenta abre o formulário certo', () => {
    expect(formularioDaFerramenta('abrir_formulario_despesa')).toBe('expense');
    expect(formularioDaFerramenta('abrir_formulario_sessoes')).toBe('sessions');
    expect(formularioDaFerramenta('abrir_formulario_pagamento')).toBe('receipt');
    expect(formularioDaFerramenta('salvar_pagamentos')).toBe('receipt');
    expect(formularioDaFerramenta('abrir_formulario_paciente')).toBe('patient');
    expect(formularioDaFerramenta('abrir_formulario_horario')).toBe('schedule');
    expect(formularioDaFerramenta('abrir_formulario_feedback')).toBe('feedback');
    for (const acao of ['edicao_paciente', 'edicao_sessao', 'exclusao_pagamento', 'edicao_despesa', 'troca_horario', 'remocao_horario']) {
      expect(formularioDaFerramenta(`abrir_formulario_${acao}`), acao).toBe('record');
    }
    expect(formularioDaFerramenta('agenda_do_dia')).toBeNull();
    expect(formularioDaFerramenta(undefined)).toBeNull();
  });
  it('o _meta do resultado diz o formulário, e só aceita os conhecidos', () => {
    expect(formularioDoResultado({ _meta: metaDoFormulario('record') })).toBe('record');
    expect(formularioDoResultado({ _meta: { 'agenda-psi/formulario': 'outro' } })).toBeNull();
    expect(formularioDoResultado(undefined)).toBeNull();
  });
});
