import { App } from '@modelcontextprotocol/ext-apps';
import type { CallToolResult } from '@modelcontextprotocol/server';
import { formularioDaFerramenta, formularioDoResultado, type Formulario } from '../src/tools/shared/formularios.js';
import { aplicarTema, instalarPonte } from './shared/app.js';
import marcacaoDespesa from './expense/index.html?raw';
import marcacaoFeedback from './feedback/index.html?raw';
import marcacaoPaciente from './patient/index.html?raw';
import marcacaoRecebimento from './receipt/index.html?raw';
import marcacaoRegistro from './record/index.html?raw';
import marcacaoHorario from './schedule/index.html?raw';
import marcacaoSessoes from './sessions/index.html?raw';

/**
 * Página única dos formulários (4.2; divergência registrada na DOCUMENTACAO-TECNICA.md,
 * seção 6). O servidor publica UM recurso para todas as ferramentas de formulário; esta
 * página descobre qual formulário montar e entrega a ele a conexão com o host.
 *
 * Ordem (8.2, passo 3: o resultado da ferramenta chega uma vez só):
 * 1. registra os handlers e guarda todo resultado que chegar;
 * 2. conecta e lê a ferramenta que abriu a página (`toolInfo` do contexto do host);
 * 3. sem `toolInfo`, espera o primeiro resultado, marcado no `_meta` pelo servidor;
 * 4. põe a marcação do formulário na página e importa o código dele, que assume a conexão
 *    em `criarFormulario` e recebe os resultados guardados.
 */

/** Marcação e código de cada formulário. O código só roda depois que a marcação existe. */
const FORMULARIOS: Record<Formulario, { marcacao: string; carregar: () => Promise<unknown> }> = {
  expense: { marcacao: marcacaoDespesa, carregar: () => import('./expense/main.js') },
  feedback: { marcacao: marcacaoFeedback, carregar: () => import('./feedback/main.js') },
  patient: { marcacao: marcacaoPaciente, carregar: () => import('./patient/main.js') },
  receipt: { marcacao: marcacaoRecebimento, carregar: () => import('./receipt/main.js') },
  record: { marcacao: marcacaoRegistro, carregar: () => import('./record/main.js') },
  schedule: { marcacao: marcacaoHorario, carregar: () => import('./schedule/main.js') },
  sessions: { marcacao: marcacaoSessoes, carregar: () => import('./sessions/main.js') },
};

const app = new App({ name: 'Agenda Psi', version: '0.6.0' });
const pendentes: CallToolResult[] = [];
let montado = false;

/**
 * Põe na página o título e o `<body>` do HTML do formulário (o build já tirou o
 * `<script>`, vite.config.ts). A marcação é do próprio build, não vem de fora: DOMParser,
 * sem `innerHTML`.
 */
function porMarcacao(html: string): void {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  document.title = doc.title || document.title;
  document.body.replaceChildren(...Array.from(doc.body.childNodes, (n) => document.importNode(n, true)));
}

/** Monta o formulário uma vez só; a primeira pista que chegar (contexto ou resultado) decide. */
async function montar(f: Formulario | null): Promise<void> {
  if (!f || montado) return;
  montado = true;
  instalarPonte(app, pendentes);
  porMarcacao(FORMULARIOS[f].marcacao);
  await FORMULARIOS[f].carregar();
}

// Handlers ANTES do connect: o formulário ainda não existe, então tudo fica guardado.
app.ontoolresult = (r) => {
  pendentes.push(r as CallToolResult);
  void montar(formularioDoResultado(r as CallToolResult));
};
app.onhostcontextchanged = aplicarTema;
app.onteardown = async () => ({});

void app.connect().then(() => {
  const ctx = app.getHostContext();
  aplicarTema(ctx);
  void montar(formularioDaFerramenta(ctx?.toolInfo?.tool.name));
});
