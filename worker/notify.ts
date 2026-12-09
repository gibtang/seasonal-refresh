// Telegram notifier.
export async function sendTelegram(env: { TELEGRAM_BOT_TOKEN?: string; TELEGRAM_CHAT_ID?: string }, text: string): Promise<boolean> {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return false;
  // Telegram hard limit 4096 chars; keep head + tail on overflow.
  const body = text.length > 4000 ? `${text.slice(0, 2000)}\n…\n${text.slice(-1500)}` : text;
  const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text: body, disable_web_page_preview: true }),
  });
  return r.ok;
}

export function formatRunReport(slot: string, results: { site: string; dataset: string; ok: boolean; detail?: string }[], ms: number): string {
  const ok = results.filter((r) => r.ok);
  const bad = results.filter((r) => !r.ok);
  const lines = [`seasonal-refresh ${slot} — ${ok.length}/${results.length} ok in ${(ms / 1000).toFixed(1)}s`];
  if (bad.length) {
    lines.push("FAILURES:");
    for (const b of bad.slice(0, 10)) lines.push(`• ${b.site}/${b.dataset}: ${b.detail ?? "error"}`);
  } else {
    const sites = [...new Set(ok.map((r) => r.site))];
    lines.push(`sites: ${sites.join(", ")}`);
  }
  return lines.join("\n");
}
