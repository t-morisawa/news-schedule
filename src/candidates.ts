import { withPage, type BrowserHandle } from "./browser.js";
import { fetchBody } from "./body.js";
import { SOURCES } from "./sources/index.js";
import type { Article, Candidates, CandidateSource, CollectedArticles } from "./types.js";

// 各ソースの候補記事を集め、記事ごとにIDを振る(本文は含まない)。
export async function collectCandidates(handle: BrowserHandle): Promise<Candidates> {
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
  return {
    timestamp: new Date().toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" }),
    sources,
  };
}

// 選定結果からIDを取り出す。1行1IDを想定するが、JSON配列などで書かれても拾えるよう
// ID形式の文字列をすべて抽出する。
export function parseSelectedIds(text: string): Set<string> {
  return new Set(text.match(/[a-z]+-\d+/g) ?? []);
}

// 選定済みIDの記事(needsAIFilter=false のソースは全件)の本文を取得する。
export async function fetchSelectedBodies(
  handle: BrowserHandle,
  candidates: Candidates,
  selected: ReadonlySet<string>,
  maxItemsPerSource: number,
): Promise<CollectedArticles> {
  const known = new Set(candidates.sources.flatMap((s) => s.articles.map((a) => a.id)));
  for (const id of selected) {
    if (!known.has(id)) console.error(`[fetch-bodies] 候補に無いIDを無視しました: ${id}`);
  }

  const sources = [];
  for (const s of candidates.sources) {
    const picked = s.needsAIFilter
      ? s.articles.filter((a) => selected.has(a.id)).slice(0, maxItemsPerSource)
      : s.articles;
    const articles: Article[] = [];
    for (const a of picked) {
      // ソース側で本文取得済み(TLDRなど)ならそのまま使う
      articles.push(a.bodyText ? a : { ...a, bodyText: await fetchBody(handle, a.url) });
    }
    sources.push({ label: s.label, error: s.error, articles });
  }
  return { timestamp: candidates.timestamp, sources };
}
