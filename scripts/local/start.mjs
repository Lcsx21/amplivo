// npm run local: app + banco local, sem depender da nuvem.
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createServer } from "vite";
import { startBackend } from "./server.mjs";

mkdirSync(".local", { recursive: true });
process.env.CRON_SECRET ??= randomUUID();
const backend = await startBackend({ dir: ".local/db", filesDir: ".local/files" });
// Na nuvem, quem faz isso é o pg_cron. As duas rotinas podem repetir sem duplicar nada.
const routines = () => backend.db.exec("select private.run_daily_billing(); select private.send_monthly_reports(); select private.domain_reminders();").catch((e) => console.error(e.message));
await routines();
setInterval(routines, 6 * 3600_000).unref();
// Monitor dos sites publicados, como o agendador faz na nuvem.
const checkSites = () => fetch(`${backend.url}/functions/v1/check-sites`, { method: "POST", headers: { "x-cron-secret": process.env.CRON_SECRET } }).catch((e) => console.error(e.message));
void checkSites();
setInterval(checkSites, 10 * 60_000).unref();
setInterval(() => backend.db.exec("select private.chat_follow_up()").catch((e) => console.error(e.message)), 5 * 60_000).unref();
process.env.VITE_SUPABASE_URL = backend.url;
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = backend.anonKey;
const vite = await createServer({ server: { port: 5173, strictPort: true } });
await vite.listen();
console.log(`
  Amplivo rodando em http://localhost:5173

  Ambiente local: os dados ficam em .local/ neste computador.
  A primeira conta criada vira administradora. Para recomeçar do zero, pare o servidor e apague .local/db.
`);
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, async () => { await vite.close(); await backend.close(); process.exit(0); });
