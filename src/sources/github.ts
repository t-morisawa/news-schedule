import type { Page } from "playwright";
import type { Article, SourceResult } from "../types.js";

const URL = "https://github.com/trending";

// AIに限らず、トレンド上位のリポジトリをそのまま返す。
// 出力にリンクは載せないため、説明文は excerpt / bodyText に持たせて本文取得も省略する。
export async function scrapeGithubTrending(page: Page, limit: number): Promise<SourceResult> {
  try {
    await page.goto(URL, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("article.Box-row", { timeout: 15_000 });

    const raw = await page.$$eval("article.Box-row", (rows) =>
      rows.map((row) => {
        const href = row.querySelector("h2 a")?.getAttribute("href") ?? "";
        const description = (row.querySelector("p")?.textContent ?? "").replace(/\s+/g, " ").trim();
        return { name: href.replace(/^\//, ""), description };
      }),
    );

    const articles: Article[] = raw
      .filter((r) => r.name)
      .slice(0, limit)
      .map((r) => ({
        source: "github",
        title: r.name,
        url: `https://github.com/${r.name}`,
        excerpt: r.description,
        bodyText: r.description || "(説明なし)",
      }));

    return { source: "github", label: "GitHub Trending", url: URL, articles };
  } catch (e) {
    return {
      source: "github",
      label: "GitHub Trending",
      url: URL,
      articles: [],
      error: e instanceof Error ? e.message : String(e),
    };
  }
}
