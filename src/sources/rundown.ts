import type { Page } from "playwright";
import type { Article, SourceResult } from "../types.js";

const URL = "https://www.therundown.ai/";

// AI専門メディアのためAIキーワード判定は行わず、トップ先頭の記事(最新)を返す。RSSは無い。
export async function scrapeRundown(page: Page, limit: number): Promise<SourceResult> {
  try {
    await page.goto(URL, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('a[href^="/news/"]', { timeout: 15_000 });

    const raw = await page.$$eval('a[href^="/news/"]', (links) => {
      // 同じ記事へのリンクが日付用・見出し用で別々にあるため、URLごとに情報を集約する。
      const byUrl = new Map<string, { title: string; url: string; publishedAt?: string }>();
      for (const a of links) {
        const href = a.getAttribute("href") ?? "";
        if (href === "/news/about") continue;
        const url = `https://www.therundown.ai${href.split("?")[0]}`;
        const item = byUrl.get(url) ?? { title: "", url };
        item.title ||= (a.textContent ?? "").replace(/\s+/g, " ").trim();
        const time = a.querySelector("time") ?? a.parentElement?.querySelector("time");
        item.publishedAt ??= time?.getAttribute("datetime") ?? undefined;
        byUrl.set(url, item);
      }
      return Array.from(byUrl.values()).filter((i) => i.title);
    });

    const articles: Article[] = raw.slice(0, limit).map((item) => ({ source: "rundown", ...item }));

    return { source: "rundown", label: "The Rundown AI", url: URL, articles };
  } catch (e) {
    return {
      source: "rundown",
      label: "The Rundown AI",
      url: URL,
      articles: [],
      error: e instanceof Error ? e.message : String(e),
    };
  }
}
