import type { Page } from "playwright";
import { withPage, type BrowserHandle } from "./browser.js";

async function fetchBodyText(page: Page, url: string): Promise<string> {
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 20_000 });
  return page.evaluate(() => {
    // textContentはscript/styleタグの中身もそのまま連結してしまう(例: dev.toの<article>内に
    // 埋め込まれたlocalStorage初期化スクリプト)ため、抽出前に除外したクローンから読み取る。
    // (page.evaluateに渡す関数内でconst宣言の関数を切り出すと、esbuildが注入する__name
    //  ヘルパーがブラウザ側の分離実行コンテキストに存在せずReferenceErrorになるため、
    //  ヘルパー関数化はせずインラインで処理する。)
    const candidates = ["article", "main", "[class*='article']", "[class*='post']", "[class*='content']"]
      .map((sel) => document.querySelector(sel))
      .filter((el): el is Element => el !== null);
    candidates.push(document.body);

    for (const el of candidates) {
      const clone = el.cloneNode(true) as Element;
      clone.querySelectorAll("script, style, noscript").forEach((n) => n.remove());
      const text = clone.textContent?.replace(/\s+/g, " ").trim() ?? "";
      if (text.length > 300 || el === document.body) return text.slice(0, 4000);
    }
    return "";
  });
}

// 本文を取得する。取れなければ空文字。
export async function fetchBody(handle: BrowserHandle, url: string): Promise<string> {
  let bodyText = "";
  // プロキシの一時的なDNS解決失敗などで極端に短い本文しか取れないことがある。
  // 間隔を空けて最大3回まで取り直す(即座の連続リトライだと同じ瞬間の障害に
  // 連続で当たりやすいため)。
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 1500));
    try {
      bodyText = await withPage(handle, (p) => fetchBodyText(p, url));
    } catch {
      bodyText = "";
    }
    if (bodyText.length >= 50) break;
  }
  return bodyText;
}
