import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { loadConfig } from "./config.js";
import { notifyAll } from "./notify.js";
import { publishFeed } from "./feed/publish.js";
import { inspectFeedText } from "./feed/schema.js";

// プロキシ必須のサンドボックスでもWebhookへ届くよう、fetchにHTTP(S)_PROXYを使わせる(browser.tsと同じ)。
process.env.NODE_USE_ENV_PROXY ??= "1";

// 引数のファイル(省略時は標準入力)のMarkdownをDiscord/Slackへ送る。
// --feed <file.json> を渡すと、そのフィードJSONもFEED_ENDPOINT_URLへPUTする。
async function main(): Promise<void> {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { feed: { type: "string" } },
  });
  const path = positionals[0];
  if (!path && process.stdin.isTTY) {
    throw new Error(
      "使い方: npm run notify -- <file.md> [--feed <file.json>]  または  npm run notify < file.md",
    );
  }

  const content = readFileSync(path ?? 0, "utf8").trim();
  if (content.length === 0) throw new Error("通知する本文が空です");

  // フィードは先に読んで検査する(送信途中で止まる半端な状態を作らないため)。
  let feedText: string | undefined;
  const feedPath = values.feed;
  if (feedPath !== undefined) {
    feedText = readFileSync(feedPath, "utf8");
    const result = inspectFeedText(feedText);
    if (!result.ok) {
      throw new Error(`${feedPath} の検査に失敗しました:\n- ${result.errors.join("\n- ")}`);
    }
  }

  const config = loadConfig();
  const hasWebhook = Boolean(config.discordWebhookUrl || config.slackWebhookUrl);
  const hasFeedEndpoint = Boolean(config.feedEndpointUrl);

  if (!hasWebhook && !hasFeedEndpoint) {
    throw new Error(
      "DISCORD_WEBHOOK_URL / SLACK_WEBHOOK_URL / FEED_ENDPOINT_URL のいずれか最低1つを環境変数に設定してください",
    );
  }
  if (hasFeedEndpoint && feedPath === undefined) {
    throw new Error("FEED_ENDPOINT_URLが設定されていますが、--feed <file> が指定されていません");
  }
  if (hasFeedEndpoint && !config.feedToken) {
    throw new Error("FEED_ENDPOINT_URLが設定されていますが、FEED_TOKENが設定されていません");
  }

  if (config.dryRun) {
    console.log(content);
    if (feedText !== undefined) console.log(`\n${feedText.trim()}`);
    console.log("\n[dry-run] webhookにもフィードにも送信しませんでした");
    return;
  }

  if (hasWebhook) {
    await notifyAll(
      { discordWebhookUrl: config.discordWebhookUrl, slackWebhookUrl: config.slackWebhookUrl },
      content,
    );
    console.log("[done] webhookへ送信完了");
  }
  if (hasFeedEndpoint) {
    await publishFeed({ endpointUrl: config.feedEndpointUrl, token: config.feedToken }, feedText!);
    console.log("[done] フィードをアップロードしました");
  } else if (feedText !== undefined) {
    console.log("[feed] FEED_ENDPOINT_URLが未設定のため、フィードは送信しませんでした");
  }
}

main().catch((e) => {
  console.error("[notify error]", e instanceof Error ? e.message : e);
  process.exit(1);
});
