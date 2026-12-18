import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { build } from 'vite';

/**
 * Monta a página única dos formulários (4.2; divergência na DOCUMENTACAO-TECNICA.md,
 * seção 6): `ui/index.html` vira um HTML só (Vite + singlefile, vite.config.ts), embutido
 * em src/ui/generated.ts, que fica fora do git.
 *
 * Falha se passar de 1,5 MB (17; teto alterado em 18/12/2026). O diretório do Claude
 * exige cada recurso abaixo de 2048 KB e todos juntos abaixo de 2 MB; a margem é para
 * o recurso nunca encostar no limite.
 */
const LIMITE_BYTES = 1536 * 1024;

await build({ configFile: 'vite.config.ts', logLevel: 'warn' });
const texto = readFileSync('ui/dist/index.html', 'utf8');
const bytes = Buffer.byteLength(texto);
if (bytes > LIMITE_BYTES) {
  console.error(`ui: ${bytes} bytes, acima do limite de ${LIMITE_BYTES} (seção 17).`);
  process.exit(1);
}
console.log(`ui: ${(bytes / 1024).toFixed(1)} KB`);

const linhas = [
  '// GERADO por scripts/build-ui.ts a partir de ui/. Não edite.',
  `export const FORMULARIOS_HTML: string = ${JSON.stringify(texto)};`,
];
mkdirSync('src/ui', { recursive: true });
writeFileSync('src/ui/generated.ts', `${linhas.join('\n')}\n`);
