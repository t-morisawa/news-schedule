# AGENTS.md

8つのサイトからAI関連ニュースを集め、日本語で要約して Discord / Slack に通知し、
ニュースフィードJSONを Cloudflare Worker へ配信するジョブ。
シェルが使えてファイルを読み書きできれば、どのエージェント環境でも実行できる。

## 定期ジョブ: AIニュースダイジェスト

このジョブの実行を依頼されたら、手順1〜4をすべて実行する。**手順4の通知まで終えて完了**とする。

1. 準備

   ```bash
   npm ci || npm install
   npx playwright install --with-deps chromium
   ```

2. 記事を集める（2-1〜2-3 を順に実行する）
   - 2-1. 候補の取得: `npm run scrape -- --out out/candidates.json`
   - 2-2. 選定: `out/candidates.json` を読み、[`prompts/select.md`](prompts/select.md) に従って選んだ記事の `id` を `out/selected.txt` に保存する
   - 2-3. 本文の取得: `npm run fetch-bodies -- --candidates out/candidates.json --selected out/selected.txt --out out/articles.json`
3. 要約とフィード作成
   - 要約: `out/articles.json` を読み、[`prompts/summarize.md`](prompts/summarize.md) に従ってMarkdownを作り、`out/summary.md` に保存する
   - フィード: `out/summary.md` を読み、[`prompts/feed.md`](prompts/feed.md) に従ってフィードJSONを作り、`out/feed.json` に保存する
4. 通知（必須・省略禁止）: `npm run notify -- out/summary.md --feed out/feed.json`
   - 送信先は環境変数 `DISCORD_WEBHOOK_URL` / `SLACK_WEBHOOK_URL` と `FEED_ENDPOINT_URL`（`FEED_TOKEN`）から読まれる。curl などで自前送信はしない
   - `out/feed.json` は送信前に32KB・スキーマ検査される。不正ならエラーになるので直して再実行する
   - 失敗したら1回だけ再実行し、それでも失敗したらエラー内容を最終報告に書く

### 守ること

- 一部ソースの取得失敗は無視して続行し、取れた分で通知する
- Playwright が起動できないなどで取得自体が失敗したら、その旨を `out/summary.md` に書いて通知する
- コミット・プッシュはしない。Webhookと `FEED_ENDPOINT_URL` 以外へ外部送信しない。対象サイトでログインやフォーム入力をしない

## 開発メモ

- 型チェック: `npm run lint`
- ソースの追加: `src/sources/` に実装し、`src/sources/index.ts` の `SOURCES` に登録、`SourceId`（`src/types.ts`）に追加する
  - AI以外の記事も含む候補を返すソースは `needsAIFilter: true` にする（手順2-2の選定対象になる）
- 要約なしでリンク一覧だけを通知する: `npm run aggregate`（AI関連かどうかはキーワードで判定）
- エージェントを使わずAPIで一括実行する: `npm run digest`（`LLM_PROVIDER` などの設定が必要。README参照）。手順2-2と3のプロンプトを共有しているので、`prompts/` を変えると両方に効く
- フィードの形式と検査: `src/feed/schema.ts`（ジョブと `worker/` で共有）。形式を変えるときは `FEED_VERSION` を上げる
- `npm run digest` は要約後に `prompts/feed.md` でもフィードを作り、notify と同じ処理で送信する
