import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { loadConfig } from "./config.js";
import { launchBrowser } from "./browser.js";
import { fetchBody } from "./body.js";
import { writeJson } from "./output.js";
import type { Article, Candidates } from "./types.js";

// 候補(npm run scrape の出力)のうち選定済みIDの記事だけ本文を取得し、要約用のJSONを出力する。
// needsAIFilter=false のソースは選定不要で全件対象。
async function main(): Promise<void> {
  const { values: args } = parseArgs({
    options: {
      candidates: { type: "string" },
      selected: { type: "string" },
      out: { type: "string" },
    },
  });
  if (!args.candidates || !args.selected) {
    throw new Error(
      "使い方: npm run fetch-bodies -- --candidates <candidates.json> --selected <selected.txt> [--out <articles.json>]",
    );
  }

  const config = loadConfig();
  const candidates = JSON.parse(readFileSync(args.candidates, "utf8")) as Candidates;
  // 1行1IDを想定するが、JSON配列などで書かれても拾えるようID形式の文字列をすべて抽出する
  const selected = new Set(readFileSync(args.selected, "utf8").match(/[a-z]+-\d+/g) ?? []);
  const known = new Set(candidates.sources.flatMap((s) => s.articles.map((a) => a.id)));
  for (const id of selected) {
    if (!known.has(id)) console.error(`[fetch-bodies] 候補に無いIDを無視しました: ${id}`);
  }

  const handle = await launchBrowser();
  try {
    const sources = [];
    for (const s of candidates.sources) {
      const picked = s.needsAIFilter
        ? s.articles.filter((a) => selected.has(a.id)).slice(0, config.maxItemsPerSource)
        : s.articles;
      const articles: Article[] = [];
      for (const a of picked) {
        // ソース側で本文取得済み(TLDRなど)ならそのまま使う
        articles.push(a.bodyText ? a : { ...a, bodyText: await fetchBody(handle, a.url) });
      }
      sources.push({ label: s.label, error: s.error, articles });
    }
    writeJson(args.out, { timestamp: candidates.timestamp, sources }, "fetch-bodies");
  } finally {
    await handle.close();
  }
}

main().catch((e) => {
  console.error("[fatal]", e instanceof Error ? e.message : e);
  process.exit(1);
});
