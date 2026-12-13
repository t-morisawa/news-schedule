# news-schedule

> Hacker News / Zenn / dev.to / Qiita / TLDR AI / The Neuron / The Rundown AI / GitHub Trending の8ソースから **AI関連トピック** を集めて、
> AIエージェントで日本語に要約して Discord または Slack の Webhook に通知する小さなジョブ。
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
- タイトル / タグから **AI 関連の記事のみ** を抽出（キーワードはカスタマイズ可）
  - TLDR AI / The Neuron はAI専門のニュースレターなのでキーワード判定せず、最新号を1件取得
- 結果を Markdown にまとめて Discord / Slack の Incoming Webhook へ送信
- スケジュール実行は利用するエージェント環境に任せる

## 仕組み

```
npm run scrape -- --out out/articles.json   記事を取得してJSON出力（決定的）
        ↓
エージェントが要約 → out/summary.md          LLMの仕事はここだけ（prompts/summarize.md）
        ↓
npm run notify -- out/summary.md            Discord/Slackへ送信（分割送信も担当）
```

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
# .env を編集してWebhookを設定
```

## 実行方法

### エージェントで定期実行する

エージェント環境のスケジューラに、次のプロンプトを登録します。

```
リポジトリの AGENTS.md にある「定期ジョブ: AIニュースダイジェスト」を手順4の通知まで実行してください。
```

環境ごとの設定例: [Claude Code Routines](./docs/claude-routines.md)

### ステップごとに手で動かす

```bash
npm run scrape -- --out out/articles.json   # --out を省略すると標準出力
# out/summary.md を用意（エージェントに要約させる、または手で書く）
DRY_RUN=1 npm run notify -- out/summary.md  # 送信せずに内容だけ確認
npm run notify -- out/summary.md            # 標準入力でも可: npm run notify < out/summary.md
```

### 要約なしでリンク一覧だけ通知する

```bash
DRY_RUN=1 npm run aggregate   # 送信せずに確認
npm run aggregate
```

## 環境変数

| 名前 | 必須 | 既定値 | 説明 |
| --- | --- | --- | --- |
| `DISCORD_WEBHOOK_URL` | △ | – | Discord 通知先（`SLACK_WEBHOOK_URL` とどちらか1つ必須） |
| `SLACK_WEBHOOK_URL` | △ | – | Slack 通知先（Incoming Webhook URL） |
| `MAX_ITEMS_PER_SOURCE` | – | `5` | 各ソースから抽出する最大件数 |
| `AI_KEYWORDS` | – | 内蔵デフォルト | カンマ区切りで判定キーワードを上書き |
| `SCRAPE_TIMEOUT_MS` | – | `30000` | ページ取得のタイムアウト（ms） |
| `DRY_RUN` | – | – | `1` で Webhook送信をスキップ |
| `BROWSER_FETCH_RELAY` | – | 自動 | `1` で Playwright の通信を Node.js の fetch 経由にする。未指定なら `HTTPS_PROXY` などがあるときだけ有効 |
| `PLAYWRIGHT_CHROMIUM_PATH` | – | – | 使用する Chromium の実行ファイルパス |

両方の Webhook URL を設定すると Discord / Slack の両方に投稿します。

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
├── scrape.ts           # npm run scrape: 記事+本文をJSON出力
├── notify-cli.ts       # npm run notify: MarkdownをWebhookへ送信
├── index.ts            # npm run aggregate: 要約なしのリンク一覧を送信
├── config.ts           # 環境変数 / キーワード判定
├── browser.ts          # Playwrightのブラウザ起動
├── notify.ts           # Discord/Slack Webhook送信
├── types.ts            # 型定義
└── sources/            # ソースごとのスクレイパー
AGENTS.md               # エージェント向けの実行手順（CLAUDE.md から参照）
prompts/summarize.md    # 要約ルールと出力形式
docs/                   # 環境ごとの設定例
.env.example            # 環境変数のテンプレ
```

## ライセンス

MIT
