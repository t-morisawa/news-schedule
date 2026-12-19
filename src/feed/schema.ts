// ニュースフィードのJSON形式の定義と検査処理。
// ジョブ側(notify/digestから送信前)とWorker(受け取り時)の両方から使うため、
// Node.js専用APIなど特定のランタイムに依存しないこと。
//
// 形式を変えるときは:
// 1. FEED_VERSION を上げる
// 2. このファイルの検査を新しい形式に合わせて更新する
// 3. README の「フィードのJSON」節を更新する
//
// 形式の例:
// {
//   "version": 2,
//   "generatedAt": "2026-12-13T09:00:00+09:00",
//   "items": [
//     { "source": "Hacker News", "headline": "OpenAI、新しい推論モデルを公開", "summary": "OpenAIが新しい推論モデルを公開。従来比で推論性能が向上した。", "url": "https://example.com/article" }
//   ]
// }

export const FEED_VERSION = 2;

// Workerが受け付ける上限(UTF-8バイト数)。日本語は1文字≈3バイトなので
// 文字数ではなくバイト数で測ること。超えるとWorkerは413を返す。
export const FEED_MAX_BYTES = 32 * 1024;

export const MAX_FEED_ITEMS = 100;
export const MAX_SOURCE_LENGTH = 20;
export const MAX_HEADLINE_LENGTH = 40;

export type FeedItem = Readonly<{
  source: string; // 表示用のソース名(例: "Hacker News")
  headline: string; // 日本語の見出し
  summary: string; // 日本語の本文(短い要約)
  url?: string; // 記事URL。無い記事もある
}>;

export type NewsFeed = Readonly<{
  version: number;
  generatedAt: string; // ISO 8601
  items: ReadonlyArray<FeedItem>;
}>;

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; errors: ReadonlyArray<string> };

// UTF-8エンコード時のバイト長
export function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

// フィードJSONテキストをまとめて検査する(バイト数 → JSONパース → 形)。
// ジョブ側が送信前に使う。Workerはステータスコードを使い分けるため、個別に検査している。
export function inspectFeedText(jsonText: string): ValidationResult<NewsFeed> {
  const bytes = utf8ByteLength(jsonText);
  if (bytes > FEED_MAX_BYTES) {
    return { ok: false, errors: [`フィードが${FEED_MAX_BYTES}バイトを超えています(${bytes}バイト)`] };
  }
  let data: unknown;
  try {
    data = JSON.parse(jsonText);
  } catch {
    return { ok: false, errors: ["フィードが有効なJSONではありません"] };
  }
  return validateFeed(data);
}

// 形のみを検査し、入力は変更しない。
// 不合格の場合は理由の配列を返す(1件ずつ日本語メッセージ)。
export function validateFeed(data: unknown): ValidationResult<NewsFeed> {
  if (!isPlainObject(data)) {
    return { ok: false, errors: ["最上位はJSONオブジェクトである必要があります"] };
  }

  const errors: string[] = [];

  const version = data["version"];
  if (version !== FEED_VERSION) {
    errors.push(`version は ${FEED_VERSION} でなければなりません(実際: ${describe(version)})`);
  }

  let generatedAt: string | undefined;
  const rawGeneratedAt = data["generatedAt"];
  if (typeof rawGeneratedAt !== "string" || !isIso8601(rawGeneratedAt)) {
    errors.push(`generatedAt は ISO 8601 の日時文字列である必要があります(実際: ${describe(rawGeneratedAt)})`);
  } else {
    generatedAt = rawGeneratedAt;
  }

  let items: FeedItem[] | undefined;
  const rawItems = data["items"];
  if (!Array.isArray(rawItems)) {
    errors.push(`items は配列である必要があります(実際: ${describe(rawItems)})`);
  } else {
    if (rawItems.length > MAX_FEED_ITEMS) {
      errors.push(`items が上限を超えています(${rawItems.length}件 > ${MAX_FEED_ITEMS}件)`);
    }
    const parsed: FeedItem[] = [];
    rawItems.forEach((raw, i) => {
      const { item, errors: itemErrors } = parseFeedItem(raw, `items[${i}]`);
      errors.push(...itemErrors);
      if (item !== undefined) parsed.push(item);
    });
    items = parsed;
  }

  if (errors.length > 0 || generatedAt === undefined || items === undefined) {
    return { ok: false, errors };
  }
  return { ok: true, value: { version: FEED_VERSION, generatedAt, items } };
}

function parseFeedItem(
  value: unknown,
  where: string,
): { item: FeedItem | undefined; errors: string[] } {
  const errors: string[] = [];
  if (!isPlainObject(value)) {
    return { item: undefined, errors: [`${where} はオブジェクトである必要があります`] };
  }

  const source = value["source"];
  if (typeof source !== "string") {
    errors.push(`${where}.source は文字列である必要があります`);
    return { item: undefined, errors };
  }
  checkDisplayText(source, MAX_SOURCE_LENGTH, `${where}.source`, errors);

  const headline = value["headline"];
  if (typeof headline !== "string") {
    errors.push(`${where}.headline は文字列である必要があります`);
    return { item: undefined, errors };
  }
  checkDisplayText(headline, MAX_HEADLINE_LENGTH, `${where}.headline`, errors);

  const summary = value["summary"];
  if (typeof summary !== "string") {
    errors.push(`${where}.summary は文字列である必要があります`);
    return { item: undefined, errors };
  }
  checkDisplayText(summary, undefined, `${where}.summary`, errors);

  let url: string | undefined;
  const rawUrl = value["url"];
  if (rawUrl !== undefined) {
    if (typeof rawUrl !== "string") {
      errors.push(`${where}.url は文字列または省略である必要があります`);
      return { item: undefined, errors };
    }
    if (!isHttpUrl(rawUrl)) {
      errors.push(`${where}.url は http:// または https:// のURLである必要があります`);
      return { item: undefined, errors };
    }
    url = rawUrl;
  }

  if (errors.length > 0) return { item: undefined, errors };
  return {
    item: url === undefined ? { source, headline, summary } : { source, headline, summary, url },
    errors,
  };
}

// 表示用文字列(ソース名・見出し・本文)のルール:
// - trim して空でないこと
// - 制御文字(改行など)を含まないこと(購読側の描画が崩れるため)
// - maxLength が指定されていればコードポイント以内(絵文字等はコードポイント単位でカウント)
function checkDisplayText(
  text: string,
  maxLength: number | undefined,
  where: string,
  errors: string[],
): void {
  if (text.trim().length === 0) {
    errors.push(`${where} が空です`);
  }
  if (/[\u0000-\u001f\u007f]/.test(text)) {
    errors.push(`${where} に制御が含まれています`);
  }
  if (maxLength === undefined) return;
  const length = [...text].length;
  if (length > maxLength) {
    errors.push(`${where} が${maxLength}文字を超えています(${length}文字)`);
  }
}

// オフセット付きまたはZのISO 8601日時(日付のみも許容)をゆるく受け付ける。
// 正規表現で形を確かめたうえで Date.parse でも検証する。
const ISO_8601_RE =
  /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|z|[+-]\d{2}:?\d{2})?)?$/;

function isIso8601(text: string): boolean {
  return ISO_8601_RE.test(text) && Number.isFinite(Date.parse(text));
}

function isHttpUrl(text: string): boolean {
  try {
    const url = new URL(text);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function describe(value: unknown): string {
  const json = JSON.stringify(value);
  return json === undefined ? String(value) : json;
}