import { describe, expect, it } from 'vitest';
import { criarApp } from '../src/app.js';
import { claimsValidas, configDeTeste, leitorSimulado, lerJsonRpc } from './helpers.js';
import { FORMULARIOS_RESOURCE_URI } from '../src/tools/shared/recurso.js';

const app = criarApp(configDeTeste, { leitorDeClaims: leitorSimulado(claimsValidas()) });
const base = 'https://mcp.exemplo.com';

/** Um `tools/list` no formato de 2025 (fallback stateless do SDK). */
function toolsList(token?: string) {
  return new Request(`${base}/mcp`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      'mcp-protocol-version': '2025-11-25',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
  });
}

describe('rotas (6.2)', () => {
  it('sem token → 401 com WWW-Authenticate apontando o resource_metadata', async () => {
    const r = await app.fetch(toolsList());
    expect(r.status).toBe(401);
    expect(r.headers.get('www-authenticate')).toMatch(
      /^Bearer .*resource_metadata="https:\/\/mcp\.exemplo\.com\/\.well-known\/oauth-protected-resource\/mcp"/,
    );
  });

  it('token adulterado → 401', async () => {
    const r = await app.fetch(toolsList('adulterado'));
    expect(r.status).toBe(401);
    expect(r.headers.get('www-authenticate')).toContain('invalid_token');
  });

  it.each(['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp'])(
    'GET %s devolve o metadata da 6.2',
    async (caminho) => {
      const r = await app.fetch(new Request(`${base}${caminho}`));
      expect(r.status).toBe(200);
      expect(r.headers.get('access-control-allow-origin')).toBe('*');
      expect(await r.json()).toEqual({
        resource: 'https://mcp.exemplo.com/mcp',
        authorization_servers: ['https://mcp.exemplo.com'],
        bearer_methods_supported: ['header'],
        resource_name: 'Agenda Psi',
        scopes_supported: ['email'],
      });
    },
  );

  it('rota desconhecida → 404', async () => {
    expect((await app.fetch(new Request(`${base}/inicio`))).status).toBe(404);
  });
});

/** `tools/list` com as capacidades do cliente no envelope de 2026-07-28 (13.4). */
function toolsListCom(capacidades?: Record<string, unknown>) {
  const params = capacidades ? { _meta: { 'io.modelcontextprotocol/clientCapabilities': capacidades } } : {};
  return new Request(`${base}/mcp`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      'mcp-protocol-version': '2025-11-25',
      authorization: 'Bearer valido',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params }),
  });
}

type ToolListada = { name: string; title?: string; annotations?: { title?: string; readOnlyHint?: boolean; destructiveHint?: boolean }; _meta?: { ui?: { visibility?: string[]; resourceUri?: string } } };
async function listar(capacidades?: Record<string, unknown>) {
  const r = await app.fetch(toolsListCom(capacidades));
  expect(r.status).toBe(200);
  const tools = (await lerJsonRpc(r)).result.tools as ToolListada[];
  return Object.fromEntries(tools.map((t) => [t.name, t]));
}

/** As 9 leituras do agente (épico 4), presentes para qualquer cliente. */
const LEITURAS = [
  'agenda_da_semana', 'agenda_do_dia', 'buscar_paciente', 'consultar_despesas', 'consultar_mes',
  'consultar_periodo', 'historico_do_paciente', 'listar_pacientes', 'listar_pendencias',
];

/** Ferramentas de formulário (épicos 2 e 5): as que o modelo vê e as que só o app chama. */
const REGISTROS = ['troca_horario', 'remocao_horario', 'edicao_paciente', 'edicao_sessao', 'exclusao_sessao', 'edicao_pagamento', 'exclusao_pagamento', 'edicao_despesa', 'exclusao_despesa'];
const FORM_MODELO = ['abrir_formulario_despesa', 'abrir_formulario_feedback', 'abrir_formulario_horario', 'abrir_formulario_paciente', 'abrir_formulario_pagamento', 'abrir_formulario_sessoes', ...REGISTROS.map((a) => `abrir_formulario_${a}`)];
const FORM_APP = ['buscar_pacientes_opcoes', 'listar_agenda', 'listar_tipos_despesa', 'salvar_despesa', 'salvar_feedback', 'salvar_horarios', 'salvar_paciente', 'salvar_pagamentos', 'salvar_sessoes', 'listar_registros', ...REGISTROS.map((a) => `salvar_${a}`)];
/** Fallbacks com prévia (13.4), um por ação. */
const FALLBACKS = ['registrar_despesa', 'registrar_feedback', 'registrar_horarios', 'registrar_paciente', 'registrar_pagamentos', 'registrar_sessoes', ...REGISTROS.map((a) => `registrar_${a}`)];
const ordenar = (xs: string[]) => [...xs].sort();

const COM_UI = { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } } };

describe('tools/list conforme o cliente (13.1 e 13.4)', () => {
  it('cliente com MCP Apps: formulário, sem o fallback', async () => {
    const t = await listar(COM_UI);
    expect(Object.keys(t).sort()).toEqual(ordenar([...LEITURAS, ...FORM_MODELO, ...FORM_APP]));
    for (const f of FORM_APP) expect(t[f]?._meta?.ui?.visibility, f).toEqual(['app']);
    for (const f of FORM_MODELO) expect(t[f]?._meta?.ui?.visibility, f).toEqual(['model']);
    expect(t.abrir_formulario_despesa?._meta?.ui?.visibility).toEqual(['model']);
    // Endereço versionado pelo conteúdo: o Claude guardava em cache o HTML antigo (épico 3).
    expect(t.abrir_formulario_despesa?._meta?.ui?.resourceUri).toMatch(/^ui:\/\/agenda-psi\/formularios-[0-9a-f]{12}\.html$/);
    // 8.2, critério 6: o que só o formulário chama fica fora da vista do modelo.
    expect(t.listar_tipos_despesa?._meta?.ui?.visibility).toEqual(['app']);
    expect(t.salvar_despesa?._meta?.ui?.visibility).toEqual(['app']);
    expect(t.consultar_despesas?._meta?.ui?.visibility).toEqual(['model']);
    for (const l of LEITURAS) {
      expect(t[l]?.annotations?.readOnlyHint, l).toBe(true);
      expect(t[l]?._meta?.ui?.visibility, l).toEqual(['model']);
    }
  });

  it('cliente que anuncia capacidades sem MCP Apps: só o fallback', async () => {
    const t = await listar({ extensions: {} });
    expect(Object.keys(t).sort()).toEqual(ordenar([...LEITURAS, ...FALLBACKS]));
    for (const f of FALLBACKS) expect(t[f]?._meta?.ui?.visibility, f).toEqual(['model']);
    expect(t.registrar_despesa?._meta?.ui?.visibility).toEqual(['model']);
  });

  it('cliente de 2025, que não repete as capacidades: só o formulário (18/12/2026)', async () => {
    // Sem o fallback, nada é gravado sem o clique em Salvar (promessa da ficha do diretório).
    const t = await listar();
    expect(Object.keys(t).sort()).toEqual(ordenar([...LEITURAS, ...FORM_MODELO, ...FORM_APP]));
  });

  it('nenhuma descrição dá instrução ao modelo (requisito do diretório)', async () => {
    for (const caps of [undefined, COM_UI, { extensions: {} }]) {
      const t = await listar(caps);
      for (const [nome, f] of Object.entries(t)) {
        const textos = [(f as { description?: string }).description ?? '', JSON.stringify((f as { inputSchema?: unknown }).inputSchema ?? {})];
        for (const x of textos) expect(x, nome).not.toMatch(/Mostre|[Pp]ergunte|Nunca envie|[Pp]refira|[Cc]hame de novo|diga isso|peça o que/);
      }
    }
  });

  it('toda ferramenta tem título e dica de leitura ou escrita (13.1, requisito do diretório)', async () => {
    // Os dois conjuntos: com formulário (cliente que não diz) e com o fallback.
    const t = { ...(await listar()), ...(await listar({ extensions: {} })) };
    for (const [nome, f] of Object.entries(t)) {
      const a = (f as { title?: string; annotations?: { title?: string; readOnlyHint?: boolean; destructiveHint?: boolean } });
      expect(a.title, nome).toBeTruthy();
      expect(a.annotations?.title, nome).toBe(a.title);
      const escreve = /^(salvar|registrar)_/.test(nome);
      expect([a.annotations?.readOnlyHint, a.annotations?.destructiveHint], nome).toEqual([!escreve, escreve]);
      expect((a.annotations as { openWorldHint?: boolean } | undefined)?.openWorldHint, nome).toBe(false);
    }
    expect(t.abrir_formulario_despesa?.title).toBe('Registrar despesa');
  });
});

describe('log da recusa de token (diagnóstico do épico 3, seção 18)', () => {
  it('o 401 registra só o motivo e o método, nunca o token', async () => {
    const linhas: string[] = [];
    const original = console.log;
    console.log = (l: string) => linhas.push(String(l));
    try {
      await app.fetch(toolsList('adulterado'));
      await app.fetch(toolsList());
    } finally {
      console.log = original;
    }
    const registros = linhas.map((l) => JSON.parse(l));
    expect(registros).toEqual([
      { evento: 'token_recusado', motivo: 'Invalid token', metodo: 'POST' },
      { evento: 'token_recusado', motivo: 'Missing Authorization header', metodo: 'POST' },
    ]);
    expect(linhas.join('\n')).not.toContain('adulterado');
  });
});

describe('escopo pedido ao cliente (épico 3: HS256 sem ID token)', () => {
  // O /oauth/token do Supabase respondeu 500 "HS256 is not suppo..." ao Claude: com o
  // escopo openid, ele precisa emitir ID token, e o projeto assina em HS256 (25.4).
  it('o 401 pede scope="email", que o cliente MCP usa antes do PRM, e nunca openid', async () => {
    const r = await app.fetch(toolsList());
    const desafio = r.headers.get('www-authenticate') ?? '';
    expect(desafio).toContain('scope="email"');
    expect(desafio).not.toContain('openid');
  });
});

describe('desvio do authorize (épico 3, opção A aprovada): o Claude sempre pede openid', () => {
  it.each(['/.well-known/oauth-authorization-server', '/.well-known/openid-configuration'])(
    'GET %s: emissor é o nosso domínio; só o authorize é nosso, o resto é do Supabase',
    async (caminho) => {
      const r = await app.fetch(new Request(`${base}${caminho}`));
      expect(r.status).toBe(200);
      const m = await r.json();
      expect(m.issuer).toBe('https://mcp.exemplo.com');
      expect(m.authorization_endpoint).toBe('https://mcp.exemplo.com/oauth/authorize');
      expect(m.token_endpoint).toBe('https://exemplo.supabase.co/auth/v1/oauth/token');
      expect(m.registration_endpoint).toBe('https://exemplo.supabase.co/auth/v1/oauth/clients/register');
      expect(m.code_challenge_methods_supported).toEqual(['S256']);
      expect(m.scopes_supported).not.toContain('openid');
    },
  );

  it('/oauth/authorize redireciona ao Supabase com a mesma query, sem openid no escopo', async () => {
    const q = 'response_type=code&client_id=c1&redirect_uri=https%3A%2F%2Fclaude.ai%2Fapi%2Fmcp%2Fauth_callback&code_challenge=abc&code_challenge_method=S256&state=xyz&scope=openid+email+profile&resource=https%3A%2F%2Fmcp.exemplo.com%2Fmcp';
    const r = await app.fetch(new Request(`${base}/oauth/authorize?${q}`));
    expect(r.status).toBe(302);
    const destino = new URL(r.headers.get('location')!);
    expect(destino.origin + destino.pathname).toBe('https://exemplo.supabase.co/auth/v1/oauth/authorize');
    const p = destino.searchParams;
    expect(p.get('scope')).toBe('email profile');
    for (const k of ['response_type', 'client_id', 'redirect_uri', 'code_challenge', 'code_challenge_method', 'state', 'resource']) {
      expect(p.get(k), k).toBe(new URLSearchParams(q).get(k));
    }
  });

  it('só openid, ou sem escopo: vira email (o padrão do Supabase)', async () => {
    for (const q of ['scope=openid', '']) {
      const r = await app.fetch(new Request(`${base}/oauth/authorize?client_id=c&${q}`));
      expect(new URL(r.headers.get('location')!).searchParams.get('scope')).toBe('email');
    }
  });

  it('o token continua sendo conferido contra o emissor do Supabase, não o nosso (6.4)', async () => {
    const r = await app.fetch(new Request(`${base}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-11-25', authorization: 'Bearer valido' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
    }));
    expect(r.status).toBe(200);
  });
});

/** Um request JSON-RPC qualquer, no formato de 2025, com token válido. */
async function chamar(method: string, params: Record<string, unknown>) {
  const r = await app.fetch(new Request(`${base}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-11-25', authorization: 'Bearer valido' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  }));
  expect(r.status).toBe(200);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (await lerJsonRpc(r)).result as any;
}

describe('recurso dos formulários para qualquer cliente (18/12/2026, 7.6 item 15)', () => {
  it('o initialize de 2025, com capabilities vazias, anuncia resources', async () => {
    const r = await chamar('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'teste', version: '1' } });
    expect(r.capabilities.resources).toBeDefined();
  });
  it.each([
    ['sem capacidades', {}],
    ['com MCP Apps', { _meta: { 'io.modelcontextprotocol/clientCapabilities': COM_UI } }],
    ['sem MCP Apps', { _meta: { 'io.modelcontextprotocol/clientCapabilities': { extensions: {} } } }],
  ])('%s: resources/list traz a página e resources/read a devolve', async (_nome, params) => {
    const lista = await chamar('resources/list', params);
    expect(lista.resources.map((x: { uri: string }) => x.uri)).toEqual([FORMULARIOS_RESOURCE_URI]);
    const lida = await chamar('resources/read', { ...params, uri: FORMULARIOS_RESOURCE_URI });
    expect(lida.contents[0].mimeType).toBe('text/html;profile=mcp-app');
    expect(lida.contents[0].text).toContain('<!doctype html>');
  });
});
