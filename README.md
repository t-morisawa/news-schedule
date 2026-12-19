# news-schedule

> Hacker News / Zenn / dev.to / Qiita / TLDR AI / The Neuron / The Rundown AI / GitHub Trending の8ソースから **AI関連トピック** を集めて、
> AIエージェントで日本語に要約して Discord または Slack の Webhook に通知する小さなジョブ。
> 要約から作ったニュースフィードJSONを Cloudflare Worker に置き、購読側（M5Stackなど）が `GET /news` で読めるようにもする。
> シェルが使えるエージェント環境ならどこでも定期実行できます（[Claude Code Routines](./docs/claude-routines.md) など）。

## できること

- 8 つの公開サイトを Playwright で巡回
  - <https://news.ycombinator.com/>
  - <https://zenn.dev/>（公開から3日以内のみ）
  - <https://dev.to/>
  - <https://qiita.com/>（公開から1週間以内のみ）
  - <https://tldr.tech/api/rss/ai>（RSS先頭 = 最新号のみ）
  - <https://www.theneurondaily.com/>（トップ先頭 = 最新号のみ）
  - <https://www.therundown.ai/>（RSSなし。トップ先頭の記事のみ。本文を300〜400字で要約）
  - <https://github.com/trending>（上位5件。AI限定ではない。リポジトリ名と説明のみ、リンクなし）
- Hacker News / Zenn / dev.to / Qiita は、タイトルとタグを見て LLM が **AI 関連の記事のみ** を選ぶ
  - TLDR AI / The Neuron / The Rundown AI はAI専門メディアなので選定せず、最新号を1件取得
- 結果を Markdown にまとめて Discord / Slack の Incoming Webhook へ送信
- 要約の見出しからニュースフィードJSONを作り、Cloudflare Worker（`PUT /news`）へ上書き保存。購読側は `GET /news` で読む（[ニュースフィードの配信](#ニュースフィードの配信)）
- スケジュール実行は利用するエージェント環境に任せる

## 仕組み

```
npm run scrape -- --out out/candidates.json   各サイトの候補記事を取得
        ↓
エージェントが選定 → out/selected.txt          AI関連の記事を選ぶ（prompts/select.md）
        ↓
npm run fetch-bodies -- ...                   選ばれた記事の本文を取得 → out/articles.json
        ↓
エージェントが要約 → out/summary.md            日本語で要約（prompts/summarize.md）
        ↓
npm run notify -- out/summary.md --feed out/feed.json
  Discord/Slackへ送信（Webhook設定時）+ フィードをWorkerへPUT（FEED_ENDPOINT_URL設定時）
```

LLMの仕事は「選定」・「要約」・「フィードの見出し作成」だけで、取得と送信はコードが行います。

エージェント向けの手順は [`AGENTS.md`](./AGENTS.md) にまとまっています。
多くのエージェント（Codex / Cursor / Devin など）は `AGENTS.md` を読み、Claude Code は `CLAUDE.md` 経由で読みます。

## 動作要件

- Node.js 20.10 以上
- Chromium（`npx playwright install chromium` で自動取得）

## セットアップ

```bash
git clone https://github.com/<your-account>/news-schedule.git
cd news-schedule
npm install
npx playwright install --with-deps chromium
cp .env.example .env
# .env を編集してWebhookやフィード配信先を設定
# （フィードを配信する場合は worker/README.md を見て Worker を用意し、FEED_ENDPOINT_URL と FEED_TOKEN を設定）
```

## 実行方法

### エージェントで定期実行する

エージェント環境のスケジューラに、次のプロンプトを登録します。

```
リポジトリの AGENTS.md にある「定期ジョブ: AIニュースダイジェスト」を手順4の通知まで実行してください。
```

環境ごとの設定例: [Claude Code Routines](./docs/claude-routines.md)

### API で定期実行する（VPS・ローカルの cron など）

エージェントを使わず、LLM の API で選定・要約して通知とフィード送信までを一括で行います。
手順と使うプロンプト（`prompts/`）はエージェントで実行する場合と同じで、途中結果は `out/` に残ります。
失敗したときは、その旨も Webhook に通知します（Webhook未設定なら通知はしません）。

`.env`（リポジトリ直下）に LLM の設定を書きます。

```bash
# Claude API（既定）
LLM_PROVIDER=anthropic
LLM_API_KEY=...
LLM_BASE_URL=https://gateway.example.com  # プロキシやゲートウェイを経由するとき

# OpenAI 互換 API（OpenAI / OpenRouter / Ollama など）
LLM_PROVIDER=openai
LLM_MODEL=...                             # 必須。接続先でのモデル名
LLM_API_KEY=...                           # ローカルサーバーなら不要
LLM_BASE_URL=http://localhost:11434/v1    # OpenAI 以外のとき
```

```bash
DRY_RUN=1 npm run digest   # 送信せずに結果を確認
npm run digest
```

cron の例（毎日 9:00）:

```cron
0 9 * * * cd /path/to/news-schedule && npm run digest >> /tmp/news-digest.log 2>&1
```

### ステップごとに手で動かす

```bash
npm run scrape -- --out out/candidates.json   # --out を省略すると標準出力
# out/selected.txt に選んだ記事のIDを1行ずつ書く（エージェントに選ばせる、または手で書く）
npm run fetch-bodies -- --candidates out/candidates.json --selected out/selected.txt --out out/articles.json
# out/summary.md を用意（エージェントに要約させる、または手で書く）
DRY_RUN=1 npm run notify -- out/summary.md --feed out/feed.json  # 送信せずに内容だけ確認
npm run notify -- out/summary.md --feed out/feed.json            # 標準入力でも可: npm run notify < out/summary.md
# --feed を付けると、Webhook送信に加えてフィードもWorkerへPUTする
```

### 要約なしでリンク一覧だけ通知する

LLM を使わない場合は、AI関連かどうかをキーワード（`AI_KEYWORDS`）で判定します。

```bash
DRY_RUN=1 npm run aggregate   # 送信せずに確認
npm run aggregate
```

## ニュースフィードの配信

要約（`out/summary.md`）から購読側向けのJSONフィードを作り、Cloudflare Worker の KV に1件だけ保存して `GET /news` で配信します。
購読側は `GET /news` とこのJSON形式だけに依存し、表示に合わせた整形（件数・文字数・フォントなど）は購読側で行います。

### フィードのJSON

```json
{
  "version": 2,
  "generatedAt": "2026-12-13T09:00:00+09:00",
  "items": [
    {
      "source": "Hacker News",
      "headline": "OpenAI、新しい推論モデルを公開",
      "summary": "OpenAIが新しい推論モデルを公開。従来比で推論性能が向上した。",
      "url": "https://example.com/article"
    }
  ]
}
```

| 項目 | 内容 | 制限 |
| --- | --- | --- |
| `version` | 形式のバージョン | `2` |
| `generatedAt` | 作成日時（ISO 8601） | |
| `items[].source` | ソース名 | 20文字以内 |
| `items[].headline` | 日本語の見出し | 40文字以内 |
| `items[].summary` | 日本語の本文（要約） | 文字数制限なし（全体32KB以内） |
| `items[].url` | 記事のURL。無い記事もある | |
| `items` | 要約に載せた記事すべて | 100件以内 |

- 全体で32KB以内（UTF-8のバイト数）
- 取得自体が失敗したときは `items` を空にして送る
- 検査処理は [`src/feed/schema.ts`](./src/feed/schema.ts) に置き、ジョブとWorkerの両方から使う
- 形式を変えるときは `version` を上げる

### 送信とWorker

```
news-schedule ── PUT /news（Authorization: Bearer <FEED_TOKEN>）──▶ Cloudflare Worker ──▶ KV（キー1つ: latest）
購読側         ── GET /news ─────────────────────────────────────▶ Cloudflare Worker
```

| リクエスト | 認証 | 動き |
| --- | --- | --- |
| `PUT /news` | `Authorization: Bearer <FEED_TOKEN>` | JSONを検査し、KVの `latest` に保存して **204**。不正なら **400**、32KBを超えたら **413** |
| `GET /news` | なし | `latest` を返す。まだ無ければ **404** |

- PUTは上書きなので、再実行してもフィードは重複しない
- GETに認証を付けない理由: 中身は公開ニュースの要約だけで、購読側にキーを持たせずに済むため
- KVの反映まで最大60秒ほどかかるが、更新は1日1回なので問題にしない
- CloudflareのAPIトークンはデプロイする手元でだけ使い、ジョブには渡さない

### セットアップ

Worker の前提とデプロイ手順（KV作成・`FEED_TOKEN` 登録・`wrangler deploy`）は [`worker/README.md`](./worker/README.md) を参照。
`.env` に `FEED_ENDPOINT_URL`（例: `https://news-feed.<account>.workers.dev/news`）と `FEED_TOKEN` を設定すると、`notify --feed` と `digest` がフィードをPUTします。
未設定ならフィードは送信せず、Discord/Slack の通知だけが動きます。
`FEED_ENDPOINT_URL` が設定されているのに `notify` に `--feed` を付け忘れるとエラー終了します（付け忘れに気づけるように）。
`DRY_RUN=1` のときは Webhook にもフィードにも送信しません。

## 環境変数

| 名前 | 必須 | 既定値 | 説明 |
| --- | --- | --- | --- |
| `DISCORD_WEBHOOK_URL` | △ | – | Discord 通知先（Webhook2つと `FEED_ENDPOINT_URL` のうち最低1つ必須） |
| `SLACK_WEBHOOK_URL` | △ | – | Slack 通知先（Incoming Webhook URL） |
| `FEED_ENDPOINT_URL` | △ | – | フィード配信先の Cloudflare Worker `/news` URL。未設定ならフィードは送らない |
| `FEED_TOKEN` | △ | – | Worker に登録した `FEED_TOKEN` と同じ値。`FEED_ENDPOINT_URL` 設定時は必須 |
| `MAX_ITEMS_PER_SOURCE` | – | `5` | 各ソースから抽出する最大件数 |
| `AI_KEYWORDS` | – | 内蔵デフォルト | カンマ区切りで判定キーワードを上書き（`npm run aggregate` のみ） |
| `SCRAPE_TIMEOUT_MS` | – | `30000` | ページ取得のタイムアウト（ms） |
| `DRY_RUN` | – | – | `1` で Webhook・フィード送信をスキップ |
| `BROWSER_FETCH_RELAY` | – | 自動 | `1` で Playwright の通信を Node.js の fetch 経由にする。未指定なら `HTTPS_PROXY` などがあるときだけ有効 |
| `PLAYWRIGHT_CHROMIUM_PATH` | – | – | 使用する Chromium の実行ファイルパス |
| `LLM_PROVIDER` | – | `anthropic` | `npm run digest` で使う API（`anthropic` / `openai`） |
| `LLM_MODEL` | △ | `claude-opus-5-5` | 使うモデル。`openai` のときは必須 |
| `LLM_API_KEY` | △ | – | API キー。`anthropic` のときは必須（`ANTHROPIC_API_KEY` でも可） |
| `LLM_BASE_URL` | – | 各 API の公式 | 接続先の URL（`ANTHROPIC_BASE_URL` / `OPENAI_BASE_URL` でも可） |

両方の Webhook URL を設定すると Discord / Slack の両方に投稿します。
リポジトリ直下に `.env` があれば読み込みます（環境変数で直接指定した値が優先）。

## 出力例（`npm run aggregate`、Discord）

```
📰 AIトレンドまとめ (2026/4/30 9:00:00)
合計 12 件 / 4ソース

## Hacker News  (3)
- [Show HN: ...](https://news.ycombinator.com/item?id=...)  _128pt · 💬42 · @someuser_
- ...

## Zenn  (4)
- [LLMエージェント設計の勘所](https://zenn.dev/...)
- ...

## DEV Community  (3)
- [Building RAG with...](https://dev.to/...)  _#ai #rag #llm_
- ...

## Qiita  (2)
- [Claude Codeで...](https://qiita.com/...)  _#claude #ai_
- ...
```

## ファイル構成

```
src/
├── scrape.ts           # npm run scrape: 候補記事をJSON出力
├── fetch-bodies.ts     # npm run fetch-bodies: 選定済み記事の本文を取得
├── digest.ts           # npm run digest: APIで選定・要約・フィード送信まで一括実行
├── llm/                # LLM API の呼び出し（Claude / OpenAI 互換）
├── feed/               # フィードの形式検査（schema.ts）とWorkerへの送信（publish.ts）
├── candidates.ts       # 候補の取得と、選定済み記事の本文取得
├── notify-cli.ts       # npm run notify: MarkdownをWebhookへ送信＋--feedでフィードをPUT
├── index.ts            # npm run aggregate: 要約なしのリンク一覧を送信
├── config.ts           # 環境変数 / キーワード判定
├── browser.ts          # Playwrightのブラウザ起動
├── notify.ts           # Discord/Slack Webhook送信
├── body.ts             # 記事本文の取得
├── types.ts            # 型定義
└── sources/            # ソースごとのスクレイパー（index.ts に一覧）
AGENTS.md               # エージェント向けの実行手順（CLAUDE.md から参照）
prompts/select.md       # AI関連記事の選定ルール
prompts/summarize.md    # 要約ルールと出力形式
prompts/feed.md         # フィードJSONの作成ルール
worker/                 # フィード配信のCloudflare Worker（専用のpackage.json/wrangler設定）
docs/                   # 環境ごとの設定例
.env.example            # 環境変数のテンプレ
```

## ライセンス

MIT
