import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { loadConfig } from "./config.js";
import { launchBrowser } from "./browser.js";
import { fetchSelectedBodies, parseSelectedIds } from "./candidates.js";
import { writeJson } from "./output.js";
import type { Candidates } from "./types.js";

// 候補(npm run scrape の出力)のうち選定済みIDの記事だけ本文を取得し、要約用のJSONを出力する。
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
  const selected = parseSelectedIds(readFileSync(args.selected, "utf8"));

  const handle = await launchBrowser();
  try {
    const articles = await fetchSelectedBodies(handle, candidates, selected, config.maxItemsPerSource);
    writeJson(args.out, articles, "fetch-bodies");
  } finally {
    await handle.close();
  }
}

main().catch((e) => {
  console.error("[fatal]", e instanceof Error ? e.message : e);
  process.exit(1);
});
