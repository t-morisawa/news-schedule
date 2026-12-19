import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { loadConfig } from "./config.js";
import { launchBrowser } from "./browser.js";
import { collectCandidates, fetchSelectedBodies, parseSelectedIds } from "./candidates.js";
import { createLLM } from "./llm/index.js";
import { notifyAll } from "./notify.js";
import { publishFeed } from "./feed/publish.js";
import { inspectFeedText } from "./feed/schema.js";
import type { Candidates } from "./types.js";

// エージェントを使わず、LLMのAPIで選定・要約して通知までを一括で行う(cron等での定期実行向け)。
// 手順は AGENTS.md の定期ジョブと同じで、途中結果は out/ に残す。
const ROOT = new URL("../", import.meta.url);
const OUT_DIR = new URL("out/", ROOT);

function readPrompt(name: string): string {
  return readFileSync(new URL(`prompts/${name}`, ROOT), "utf8");
}

function save(name: string, content: string): void {
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(new URL(name, OUT_DIR), content.endsWith("\n") ? content : `${content}\n`);
}

// 選定に必要な情報だけを渡す(選定不要のソースと本文は除く)
function forSelection(candidates: Candidates): unknown {
  return {
    sources: candidates.sources
      .filter((s) => s.needsAIFilter)
      .map((s) => ({
        ...s,
        articles: s.articles.map(({ bodyText: _bodyText, ...a }) => a),
      })),
  };
}

async function main(): Promise<void> {
  const config = loadConfig();
  const target = { discordWebhookUrl: config.discordWebhookUrl, slackWebhookUrl: config.slackWebhookUrl };
  // 時間のかかる取得の前に、LLMの設定ミスを検出する
  const llm = createLLM();
  console.error(`[digest] start llm=${llm.name} dryRun=${config.dryRun}`);

  try {
    const handle = await launchBrowser();
    let articlesJson: string;
    try {
      const candidates = await collectCandidates(handle);
      save("candidates.json", JSON.stringify(candidates, null, 2));
      console.error(`[digest] 候補 ${candidates.sources.reduce((n, s) => n + s.articles.length, 0)} 件`);

      const selectedText = await llm.complete(readPrompt("select.md"), JSON.stringify(forSelection(candidates)));
      save("selected.txt", selectedText);
      const selected = parseSelectedIds(selectedText);
      console.error(`[digest] 選定 ${selected.size} 件`);

      const articles = await fetchSelectedBodies(handle, candidates, selected, config.maxItemsPerSource);
      articlesJson = JSON.stringify(articles, null, 2);
      save("articles.json", articlesJson);
    } finally {
      await handle.close();
    }

    const summary = await llm.complete(readPrompt("summarize.md"), articlesJson);
    save("summary.md", summary);
    console.error("[digest] 要約を out/summary.md に保存しました");

    // エージェント手順(AGENTS.md手順3)と同じプロンプトでフィードを作り、送信前に検査する
    const feedJson = await llm.complete(readPrompt("feed.md"), summary);
    const feedCheck = inspectFeedText(feedJson);
    if (!feedCheck.ok) {
      throw new Error(`フィードの検査に失敗しました:\n- ${feedCheck.errors.join("\n- ")}`);
    }
    save("feed.json", feedJson);
    console.error("[digest] フィードを out/feed.json に保存しました");

    const hasWebhook = Boolean(config.discordWebhookUrl || config.slackWebhookUrl);
    const hasFeedEndpoint = Boolean(config.feedEndpointUrl);
    if (!hasWebhook && !hasFeedEndpoint) {
      throw new Error(
        "DISCORD_WEBHOOK_URL / SLACK_WEBHOOK_URL / FEED_ENDPOINT_URL のいずれか最低1つを環境変数に設定してください",
      );
    }

    if (config.dryRun) {
      console.log(summary);
      console.log(`\n${feedJson.trim()}`);
      console.log("\n[dry-run] webhookにもフィードにも送信しませんでした");
      return;
    }
    if (hasWebhook) {
      await notifyAll(target, summary);
      console.error("[digest] webhookへ送信完了");
    }
    if (hasFeedEndpoint) {
      await publishFeed({ endpointUrl: config.feedEndpointUrl, token: config.feedToken }, feedJson);
      console.error("[digest] フィードをアップロードしました");
    }
  } catch (e) {
    // 定期実行で失敗に気付けるよう、失敗したこと自体を通知する
    if (!config.dryRun) {
      const message = e instanceof Error ? e.message : String(e);
      await notifyAll(target, `⚠️ AIニュースダイジェストの作成に失敗しました: ${message}`).catch(() => undefined);
    }
    throw e;
  }
}

main().catch((e) => {
  console.error("[digest error]", e instanceof Error ? e.message : e);
  process.exit(1);
});
