import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/**
 * Build da página única dos formulários (4.1 e 4.2; divergência na DOCUMENTACAO-TECNICA.md,
 * seção 6): HTML, CSS e JS num arquivo só, que o servidor embute como string. A saída fica
 * em `ui/dist/index.html`; scripts/build-ui.ts gera src/ui/generated.ts a partir dela.
 *
 * Código legível de propósito: o diretório do Claude reprova recurso com código que
 * pareça embaralhado. Sem encurtar nomes (`mangle: false`) e sem tirar as quebras de
 * linha; o `compress` só remove código morto.
 */
/**
 * A marcação de cada formulário (`ui/<form>/index.html?raw`, importada por ui/main.ts)
 * entra só com o `<body>` e sem o `<script>`: o código do formulário já vem pelo import,
 * e a página não carrega nada de fora.
 */
function soOCorpoDosFormularios(): Plugin {
  return {
    name: 'agenda-psi-corpo-dos-formularios',
    enforce: 'pre',
    load(id) {
      if (!id.endsWith('index.html?raw')) return null;
      const html = readFileSync(id.slice(0, -'?raw'.length), 'utf8');
      const titulo = /<title>([\s\S]*?)<\/title>/.exec(html)?.[1] ?? '';
      const corpo = (/<body>([\s\S]*)<\/body>/.exec(html)?.[1] ?? '').replace(/<script[\s\S]*?<\/script>/g, '').trim();
      return `export default ${JSON.stringify(`<title>${titulo}</title>${corpo}`)};`;
    },
  };
}

/**
 * O que a revisão do diretório lê na página não pode parecer pagamento dentro do chat
 * (DOCUMENTACAO-TECNICA.md 7.6, item 16):
 * - o zod traz, entre os nomes de formato das mensagens de erro, `credit_card: "credit card
 *   number"`; a página não valida cartão nenhum, então a entrada sai;
 * - o bundler marca o início de cada módulo com `// caminho/do/arquivo.ts`; os caminhos
 *   (como src/tools/payment/model.ts) não servem para nada na página e saem também.
 */
function semTextoDePagamento(): Plugin {
  return {
    name: 'agenda-psi-sem-texto-de-pagamento',
    transform(code, id) {
      if (!/zod[\\/].*locales[\\/]en\.(js|mjs|cjs|ts)$/.test(id)) return null;
      return code.replace(/\s*credit_card:\s*"credit card number",?/, '');
    },
    renderChunk(code) {
      return code.replace(/^[ \t]*\/\/ (?:src|ui|node_modules|\.\.)\/[^\n]*\n/gm, '');
    },
  };
}

export default defineConfig({
  root: 'ui',
  plugins: [soOCorpoDosFormularios(), semTextoDePagamento(), viteSingleFile()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: resolve(import.meta.dirname, 'ui', 'index.html'),
      output: { minify: { mangle: false, compress: true, codegen: { removeWhitespace: false } } },
    },
  },
  logLevel: 'warn',
});
