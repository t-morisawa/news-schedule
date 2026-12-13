import { parseArgs } from "node:util";
import { launchBrowser } from "./browser.js";
import { collectCandidates } from "./candidates.js";
import { writeJson } from "./output.js";

// 各ソースの候補記事をJSONで出力する(本文は含まない)。
// AI関連の選定と本文取得は後段(prompts/select.md と npm run fetch-bodies)で行う。
async function main(): Promise<void> {
  const { values: args } = parseArgs({ options: { out: { type: "string" } } });
  const handle = await launchBrowser();
  try {
    writeJson(args.out, await collectCandidates(handle), "scrape");
  } finally {
    await handle.close();
  }
}

main().catch((e) => {
  console.error("[fatal]", e);
  process.exit(1);
});
