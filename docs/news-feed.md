# 設計: ニュースフィードの配信

収集・要約したニュースを JSON のフィードにして Cloudflare Worker に置き、GET で読めるようにする。
最初の購読側は M5Stack の LED 表示で、別リポジトリで作る。

## リポジトリの分担

| リポジトリ | 責務 |
| --- | --- |
| news-schedule（このリポジトリ） | ニュースの収集・要約、Discord / Slack への通知、フィードの配信（Worker を含む） |
| news-ticker-m5stack（新規） | フィードを取得して M5Stack に表示する |

- このリポジトリは汎用のニュース収集に機能を限定し、購読側のことは知らない。フィードを Worker に送るところまでが責務
- 両者の約束はフィードの JSON 形式と `GET /news` だけ。表示に合わせた整形（件数、文字数、フォントなど）は購読側で行う
- 形式を変えるときは `version` を上げる

## 構成

```
news-schedule       ── PUT /news（FEED_TOKEN）──▶ Cloudflare Worker ──▶ KV（キー1つ）
news-ticker-m5stack ── GET /news ──────────────▶ Cloudflare Worker
```

- Discord / Slack への送信は残す。環境変数を外せばフィードだけに送れる
- 置き場所に Cloudflare Workers を選んだ理由: ジョブに渡すキーが漏れても、できるのはフィードの上書きだけで済む。GitHub Gist だと、トークンでアカウントのすべての Gist を書き換えられる

## フィードの JSON

```json
{
  "version": 1,
  "generatedAt": "2026-12-13T09:00:00+09:00",
  "items": [
    {
      "source": "Hacker News",
      "headline": "OpenAI、新しい推論モデルを公開",
      "url": "https://example.com/article"
    }
  ]
}
```

| 項目 | 内容 | 制限 |
| --- | --- | --- |
| `version` | 形式のバージョン | `1` |
| `generatedAt` | 作成日時（ISO 8601） | |
| `items[].source` | ソース名 | 20文字以内 |
| `items[].headline` | 日本語の見出し | 40文字以内 |
| `items[].url` | 記事の URL。無い記事もある | |
| `items` | 要約に載せた記事すべて | 100件以内 |

- 全体で32KB以内にする（Worker が受け付ける上限）
- 取得自体が失敗したときは、`items` を空にして送る
- 検査処理は `src/feed/schema.ts` に置き、ジョブと Worker の両方から使う

## ジョブ側

### 手順（AGENTS.md）

- 手順3: `out/summary.md` を作ったあと、`prompts/feed.md`（新規）に従って `out/feed.json` を作る
  - 入力は `out/summary.md`。要約済みの内容から見出しを作るので、トークンが少なく済み、Discord と内容も揃う
- 手順4: `npm run notify -- out/summary.md --feed out/feed.json`
- 「Webhook以外へ外部送信しない」を「Webhook と `FEED_ENDPOINT_URL` 以外へ外部送信しない」に変える

### npm run notify

`--feed <file>` を追加する。環境変数は `FEED_ENDPOINT_URL`（例 `https://news-feed.<account>.workers.dev/news`）と `FEED_TOKEN`。

| `FEED_ENDPOINT_URL` | `--feed` | 動き |
| --- | --- | --- |
| あり | あり | JSON を検査して PUT する。不正ならエラー終了 |
| あり | なし | エラー終了（付け忘れに気づけるように） |
| なし | あり | フィードには送らず、その旨をログに出す |

- 送信先が1つも設定されていないときのエラーにフィードも含める
- `DRY_RUN` のときは送らずに JSON を表示する
- PUT は上書きなので、再実行してもフィードは重複しない

### npm run digest

要約のあとに `prompts/feed.md` で LLM をもう1回呼び、notify と同じ処理で送る。

## Worker

`worker/` に置く（専用の package.json と wrangler の設定を持つ）。デプロイは手元から `npx wrangler deploy` で行う。

| | 認証 | 動き |
| --- | --- | --- |
| `PUT /news` | `Authorization: Bearer <FEED_TOKEN>` | JSON を検査し、KV の `latest` に保存して 204 を返す |
| `GET /news` | なし | `latest` を返す。まだ無ければ 404 |

- `FEED_TOKEN` は `wrangler secret put FEED_TOKEN` で登録し、比較は定数時間で行う
- 検査に通らなければ 400、32KB を超えたら 413 を返す
- GET に認証を付けない理由: 中身は公開ニュースの要約だけで、購読側にキーを持たせずに済む
- KV は反映まで最大60秒ほどかかるが、更新は1日1回なので問題にしない
- Cloudflare の API トークンはデプロイする手元でだけ使い、ジョブには渡さない

### FEED_TOKEN が漏れた場合

- できるのはフィードの上書きだけ。形と長さは Worker が検査する。ほかの Cloudflare リソースには触れない
- KV の無料枠（書き込みは1日1,000回）を使い切られる可能性はある
- 対処は `wrangler secret put` での差し替えと、ジョブ側の環境変数の更新。定期的なローテはしない

## 未決事項

- Routines の実行環境が送信先を許可リストで絞っている場合、Worker のドメインを許可する必要がある
- 見出しの文字数（40文字は仮の値）

## 作業の順番

1. フィードの検査処理と Worker
2. `prompts/feed.md` と `npm run notify` の `--feed`
3. AGENTS.md / README / docs/claude-routines.md / .env.example
4. news-ticker-m5stack（別リポジトリ）
