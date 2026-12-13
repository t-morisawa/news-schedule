import type { Page } from "playwright";
import type { SourceResult } from "../types.js";
import { scrapeHackerNews } from "./hackernews.js";
import { scrapeZenn } from "./zenn.js";
import { scrapeDevTo } from "./devto.js";
import { scrapeQiita } from "./qiita.js";
import { scrapeTldr } from "./tldr.js";
import { scrapeNeuron } from "./neuron.js";
import { scrapeRundown } from "./rundown.js";
import { scrapeGithubTrending } from "./github.js";

export type SourceDef = Readonly<{
  scrape: (page: Page) => Promise<SourceResult>;
  // trueのソースは候補を全件返すので、AI関連かどうかの選定(LLMまたはキーワード)が必要。
  needsAIFilter: boolean;
}>;

export const SOURCES: ReadonlyArray<SourceDef> = [
  { scrape: scrapeHackerNews, needsAIFilter: true },
  { scrape: scrapeZenn, needsAIFilter: true },
  { scrape: scrapeDevTo, needsAIFilter: true },
  { scrape: scrapeQiita, needsAIFilter: true },
  { scrape: scrapeTldr, needsAIFilter: false },
  { scrape: (p) => scrapeNeuron(p, 1), needsAIFilter: false },
  { scrape: (p) => scrapeRundown(p, 1), needsAIFilter: false },
  { scrape: (p) => scrapeGithubTrending(p, 5), needsAIFilter: false },
];
