import { isAIArticle, loadConfig } from "./config.js";
import { launchBrowser, withPage } from "./browser.js";
import { SOURCES } from "./sources/index.js";
import { buildSummary, notifyAll } from "./notify.js";
import type { SourceResult } from "./types.js";

// 要約なしでリンク一覧を通知する。AI関連かどうかはキーワードで判定する。
async function main(): Promise<void> {
  const config = loadConfig();

  console.log(`[start] dryRun=${config.dryRun} max=${config.maxItemsPerSource}`);

  const handle = await launchBrowser();
  const results: SourceResult[] = [];

  try {
    const settled = await Promise.allSettled(
      SOURCES.map(async (def) => {
        const r = await withPage(handle, def.scrape);
        if (!def.needsAIFilter) return r;
        const articles = r.articles
          .filter((a) => isAIArticle(a, config.aiKeywords))
          .slice(0, config.maxItemsPerSource);
        return { ...r, articles };
      }),
    );
    for (const s of settled) {
      if (s.status === "fulfilled") {
        results.push(s.value);
      } else {
        console.error("[scrape error]", s.reason);
      }
    }
  } finally {
    await handle.close();
  }

  const summary = buildSummary(results);
  console.log("\n--- summary ---\n");
  console.log(summary);

  if (config.dryRun) {
    console.log("\n[dry-run] webhookには送信しませんでした");
    return;
  }

  try {
    await notifyAll(
      {
        discordWebhookUrl: config.discordWebhookUrl,
        slackWebhookUrl: config.slackWebhookUrl,
      },
      summary,
    );
    console.log("[done] webhookへ送信完了");
  } catch (e) {
    console.error("[notify error]", e instanceof Error ? e.message : e);
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error("[fatal]", e);
  process.exit(1);
});
