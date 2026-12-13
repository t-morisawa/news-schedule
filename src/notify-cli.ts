import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { loadConfig } from "./config.js";
import { notifyAll } from "./notify.js";

// プロキシ必須のサンドボックスでもWebhookへ届くよう、fetchにHTTP(S)_PROXYを使わせる(browser.tsと同じ)。
process.env.NODE_USE_ENV_PROXY ??= "1";

// 引数のファイル(省略時は標準入力)のMarkdownをDiscord/Slackへ送る。
async function main(): Promise<void> {
  const { positionals } = parseArgs({ allowPositionals: true });
  const path = positionals[0];
  if (!path && process.stdin.isTTY) {
    throw new Error("使い方: npm run notify -- <file.md>  または  npm run notify < file.md");
  }

  const content = readFileSync(path ?? 0, "utf8").trim();
  if (content.length === 0) throw new Error("通知する本文が空です");

  const config = loadConfig();
  if (config.dryRun) {
    console.log(content);
    console.log("\n[dry-run] webhookには送信しませんでした");
    return;
  }

  await notifyAll(
    { discordWebhookUrl: config.discordWebhookUrl, slackWebhookUrl: config.slackWebhookUrl },
    content,
  );
  console.log("[done] webhookへ送信完了");
}

main().catch((e) => {
  console.error("[notify error]", e instanceof Error ? e.message : e);
  process.exit(1);
});
