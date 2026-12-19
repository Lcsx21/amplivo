// Gera public/compartilhar.png, a imagem que aparece ao enviar o link no WhatsApp e nas redes.
// npm run imagem            usa Amplivo e o azul padrão
// npm run imagem -- "Outro nome" "#0f766e" "Outra frase" "#ff7a59"
import { readFileSync, readdirSync } from "node:fs";
import { chromium } from "playwright-core";

const [name = "Amplivo", color = "#2b3fe0", title = "Seu site pronto e bem cuidado, por uma mensalidade.", second = "#ff7a59"] = process.argv.slice(2);
const dir = "node_modules/@fontsource-variable/instrument-sans/files/";
const font = readFileSync(dir + readdirSync(dir).find((f) => /latin-wdth-normal/.test(f) && !/ext/.test(f))).toString("base64");
const safe = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
const ink = 0.299 * r + 0.587 * g + 0.114 * b > 165 ? "#0c1030" : "#fff";

const browser = await chromium.launch({ channel: "msedge" });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(`<style>
  @font-face { font-family: F; src: url(data:font/woff2;base64,${font}); font-weight: 400 700; font-stretch: 75% 100%; }
  * { margin: 0; box-sizing: border-box } body { width: 1200px; height: 630px; background: ${color}; color: ${ink}; font-family: F; position: relative; overflow: hidden }
  .bars { position: absolute; inset: 0; display: flex; align-items: flex-end; gap: 18px } .bars i { flex: 1; background: currentColor; opacity: .1; border-radius: 18px 18px 0 0 }
  main { position: relative; height: 100%; padding: 68px 76px; display: flex; flex-direction: column; justify-content: space-between }
  .logo { display: flex; align-items: center; gap: 18px; font-size: 44px; font-weight: 650; letter-spacing: -.025em } svg { width: 56px }
  h1 { font-size: 112px; line-height: .95; letter-spacing: -.03em; font-stretch: 84%; font-weight: 660; max-width: 1040px; text-wrap: balance }
</style><div class="bars">${[16, 24, 34, 46, 60, 77, 96].map((h) => `<i style="height:${h}%"></i>`).join("")}</div>
<main><div class="logo"><svg viewBox="0 0 24 24"><path fill="currentColor" d="M1 22v-4.5l4.5-9V22zM7 22V5.5l2-4h2.5V22z"/><path fill="${second}" d="M13 1.5h1.6L23 22h-5.4L13 10.2z"/></svg>${safe(name)}</div><h1>${safe(title)}</h1></main>`);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: "public/compartilhar.png" });
await browser.close();
console.log("Imagem salva em public/compartilhar.png");
