/** O Vite entrega `*.html?raw` como texto (ui/main.ts monta a marcação dos formulários). */
declare module '*.html?raw' {
  const texto: string;
  export default texto;
}
