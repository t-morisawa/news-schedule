import { parseArgs } from "node:util";
import { launchBrowser, withPage } from "./browser.js";
import { writeJson } from "./output.js";
import { SOURCES } from "./sources/index.js";
import type { Candidates, CandidateSource } from "./types.js";

// 各ソースの候補記事をJSONで出力する(本文は含まない)。
// AI関連の選定と本文取得は後段(prompts/select.md と npm run fetch-bodies)で行う。
async function main(): Promise<void> {
  const { values: args } = parseArgs({ options: { out: { type: "string" } } });
  const handle = await launchBrowser();

  try {
    // fetch中継時(browser.ts参照)は全リクエストが単一のNode fetchを通るため、
    // 複数ソースを並列に開くと接続を奪い合い、waitForSelectorがタイムアウトしやすくなる。
    // そのため逐次実行にしてソースごとの取りこぼしを防ぐ。
    const sources: CandidateSource[] = [];
    for (const def of SOURCES) {
      try {
        const r = await withPage(handle, def.scrape);
        sources.push({
          source: r.source,
          label: r.label,
          error: r.error ?? null,
          needsAIFilter: def.needsAIFilter,
          articles: r.articles.map((a, i) => ({ id: `${r.source}-${i + 1}`, ...a })),
        });
      } catch (e) {
        console.error("[scrape error]", e);
      }
    }

    const output: Candidates = {
      timestamp: new Date().toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" }),
      sources,
    };
    writeJson(args.out, output, "scrape");
  } finally {
    await handle.close();
  }
}

main().catch((e) => {
  console.error("[fatal]", e);
  process.exit(1);
});
