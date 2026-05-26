/** Optional Discord / Telegram alerts after simulation (env-driven). */

export async function notifySimulationResult(summary: {
  readyForSigning: boolean;
  network: string;
  mode: string;
  requestId: string;
}): Promise<void> {
  const text = `L2 Simulation ${summary.readyForSigning ? "PASSED" : "BLOCKED"} | ${summary.network} | ${summary.mode} | ${summary.requestId}`;

  const discord = process.env.DISCORD_WEBHOOK_URL?.trim();
  if (discord) {
    await fetch(discord, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: text }),
    }).catch(() => undefined);
  }

  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
  if (token && chatId) {
    const url = `https://api.telegram.org/bot${token}/sendMessage`;
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text }),
    }).catch(() => undefined);
  }
}
