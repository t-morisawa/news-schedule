import { existsSync } from "node:fs";
import type { Article } from "./types.js";

const DEFAULT_AI_KEYWORDS = [
  "ai",
  "a.i.",
  "artificial intelligence",
  "machine learning",
  "ml",
  "deep learning",
  "llm",
  "large language model",
  "gpt",
  "chatgpt",
  "claude",
  "gemini",
  "anthropic",
  "openai",
  "copilot",
  "cursor",
  "agent",
  "agentic",
  "rag",
  "transformer",
  "diffusion",
  "stable diffusion",
  "embedding",
  "fine-tune",
  "fine-tuned",
  "fine-tuning",
  "fine tuning",
  "prompt",
  "mcp",
  "vector",
  "neural",
  "人工知能",
  "機械学習",
  "深層学習",
  "生成ai",
  "生成系ai",
  "言語モデル",
  "プロンプト",
  "エージェント",
] as const;

export type Config = Readonly<{
  discordWebhookUrl?: string;
  slackWebhookUrl?: string;
  feedEndpointUrl?: string;
  feedToken?: string;
  maxItemsPerSource: number;
  aiKeywords: ReadonlyArray<string>;
  dryRun: boolean;
  scrapeTimeoutMs: number;
}>;

// リポジトリ直下の .env があれば読み込む(既に設定済みの環境変数は上書きしない)
const ENV_FILE = new URL("../.env", import.meta.url);

export function loadConfig(): Config {
  if (existsSync(ENV_FILE) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(ENV_FILE);
  }
  const customKeywords = (process.env.AI_KEYWORDS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s.length > 0);

  const keywords = customKeywords.length > 0 ? customKeywords : DEFAULT_AI_KEYWORDS;

  const max = Number.parseInt(process.env.MAX_ITEMS_PER_SOURCE ?? "5", 10);
  const timeout = Number.parseInt(process.env.SCRAPE_TIMEOUT_MS ?? "30000", 10);

  return {
    discordWebhookUrl: process.env.DISCORD_WEBHOOK_URL || undefined,
    slackWebhookUrl: process.env.SLACK_WEBHOOK_URL || undefined,
    feedEndpointUrl: process.env.FEED_ENDPOINT_URL || undefined,
    feedToken: process.env.FEED_TOKEN || undefined,
    maxItemsPerSource: Number.isFinite(max) && max > 0 ? max : 5,
    aiKeywords: keywords,
    dryRun: process.env.DRY_RUN === "1" || process.env.DRY_RUN === "true",
    scrapeTimeoutMs: Number.isFinite(timeout) && timeout > 0 ? timeout : 30000,
  };
}

// 英数字のみのキーワード("ai", "ml", "rag"等)は他の単語に埋め込まれた部分文字列として
// 誤マッチしやすい(例: "ai"→"Airport"/"Paint", "ml"→"html", "rag"→"average"/"storage")。
// そのため英数字キーワードは前後が英数字でない場合のみ("単語"として)マッチさせる。
// 複数形("LLMs", "agents"等)も拾うため末尾の "s" は許容する。ただし2文字以下は
// 誤マッチ("ml"→"MLS"等)を避けるため許容しない。
// 日本語キーワードは単語区切りが無いため従来通り部分一致で判定する。
const ALPHANUMERIC_KEYWORD = /^[a-z0-9.+#-]+$/;

function buildKeywordRegex(keyword: string): RegExp {
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const plural = keyword.length >= 3 ? "s?" : "";
  return new RegExp(`(?<![a-z0-9])${escaped}${plural}(?![a-z0-9])`);
}

export function isAIRelated(text: string, keywords: ReadonlyArray<string>): boolean {
  const lower = text.toLowerCase();
  return keywords.some((k) =>
    ALPHANUMERIC_KEYWORD.test(k) ? buildKeywordRegex(k).test(lower) : lower.includes(k),
  );
}

const DAY_MS = 24 * 60 * 60 * 1000;

// 公開日時(ISO8601)が現在からdays日以内か。日時が無い/不正な場合は false。
export function isWithinDays(publishedAt: string | undefined, days: number, now = Date.now()): boolean {
  if (!publishedAt) return false;
  const t = Date.parse(publishedAt);
  return Number.isFinite(t) && now - t <= days * DAY_MS;
}

// タイトルとタグ(あれば)をキーワードで判定する。
export function isAIArticle(article: Article, keywords: ReadonlyArray<string>): boolean {
  return isAIRelated([article.title, ...(article.tags ?? [])].join(" "), keywords);
}
