import { existsSync } from "node:fs";
import { chromium, type Browser, type BrowserContext, type Page, type Route } from "playwright";

const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15";

// プロキシ必須のサンドボックス(Claude Code Routines等)はTLS再終端型プロキシで、
// ChromiumのTLSスタック(ECH等)と相性が悪く直接ナビゲーションが失敗する。
// その場合は全リクエストをNode.jsのfetch(プロキシ対応)で代行しレスポンスをそのままfulfillする。
// BROWSER_FETCH_RELAY=1/0 で明示指定。未指定ならプロキシ環境変数があるときだけ有効。
process.env.NODE_USE_ENV_PROXY ??= "1";

function shouldRelayViaFetch(): boolean {
  const flag = process.env.BROWSER_FETCH_RELAY;
  if (flag === "1" || flag === "true") return true;
  if (flag === "0" || flag === "false") return false;
  const { HTTPS_PROXY, https_proxy, HTTP_PROXY, http_proxy } = process.env;
  return Boolean(HTTPS_PROXY || https_proxy || HTTP_PROXY || http_proxy);
}

const STRIPPED_RESPONSE_HEADERS = new Set(["content-encoding", "content-length", "transfer-encoding"]);

async function fulfillViaFetch(route: Route): Promise<void> {
  const request = route.request();
  const url = request.url();
  if (!url.startsWith("http://") && !url.startsWith("https://")) {
    return route.continue();
  }
  try {
    const headers = { ...request.headers() };
    delete headers["host"];
    delete headers["content-length"];
    const postData = request.postDataBuffer();
    // 1本のリクエストがプロキシ越しにハングすると、Chromiumのホスト単位の同時接続数上限
    // に空きが出ず、ページ全体の読み込みを道連れにして止めてしまう。個別にタイムアウトを切る。
    const res = await fetch(url, {
      method: request.method(),
      headers,
      body: postData ? new Uint8Array(postData) : undefined,
      redirect: "follow",
      signal: AbortSignal.timeout(10_000),
    });
    const body = Buffer.from(await res.arrayBuffer());
    const responseHeaders: Record<string, string> = {};
    res.headers.forEach((value, key) => {
      if (!STRIPPED_RESPONSE_HEADERS.has(key.toLowerCase())) responseHeaders[key] = value;
    });
    await route.fulfill({ status: res.status, headers: responseHeaders, body });
  } catch {
    await route.abort();
  }
}

export type BrowserHandle = Readonly<{
  browser: Browser;
  context: BrowserContext;
  newPage: () => Promise<Page>;
  close: () => Promise<void>;
}>;

// Claude Code Routinesのクラウド実行環境ではこのパスにChromiumがプリインストールされており、
// `npx playwright install`で取得したリビジョンと食い違って起動に失敗することがあるため優先的に使う。
// 存在しない環境(ローカル開発など)では通常通りPlaywrightが解決したパスにフォールバックする。
const PREINSTALLED_CHROMIUM_PATH = "/opt/pw-browsers/chromium";

function resolveExecutablePath(): string | undefined {
  if (process.env.PLAYWRIGHT_CHROMIUM_PATH) return process.env.PLAYWRIGHT_CHROMIUM_PATH;
  return existsSync(PREINSTALLED_CHROMIUM_PATH) ? PREINSTALLED_CHROMIUM_PATH : undefined;
}

export async function launchBrowser(): Promise<BrowserHandle> {
  const browser = await chromium.launch({
    headless: true,
    executablePath: resolveExecutablePath(),
  });
  const context = await browser.newContext({
    userAgent: USER_AGENT,
    locale: "ja-JP",
    timezoneId: "Asia/Tokyo",
    viewport: { width: 1366, height: 900 },
    ignoreHTTPSErrors: true,
  });
  context.setDefaultNavigationTimeout(30_000);
  if (shouldRelayViaFetch()) await context.route("**/*", fulfillViaFetch);

  return {
    browser,
    context,
    newPage: () => context.newPage(),
    close: async () => {
      await context.close().catch(() => undefined);
      await browser.close().catch(() => undefined);
    },
  };
}

// 新しいページでfnを実行し、終わったらページを閉じる。
export async function withPage<T>(handle: BrowserHandle, fn: (p: Page) => Promise<T>): Promise<T> {
  const page = await handle.newPage();
  try {
    return await fn(page);
  } finally {
    await page.close().catch(() => undefined);
  }
}
