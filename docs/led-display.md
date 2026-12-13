# 設計: M5Stack にニュースを表示する

ニュースを M5Stack の LED に表示する。
ジョブは表示用の JSON を Cloudflare Worker に置き、M5Stack がそれを定期的に取りに行く。

## 構成

```
ジョブ  ── PUT /news（LED_TOKEN）──▶ Cloudflare Worker ──▶ KV（キー1つ）
M5Stack ── GET /news ─────────────▶ Cloudflare Worker
```

- Discord / Slack への送信は残す。環境変数を外せば LED だけに送れる
- 置き場所に Cloudflare Workers を選んだ理由: ジョブに渡すキーが漏れても、できるのは表示内容の上書きだけで済む。GitHub Gist だと、トークンでアカウントのすべての Gist を書き換えられる

## 表示用 JSON

```json
{
  "version": 1,
  "generatedAt": "2026-12-13T09:00:00+09:00",
  "items": [
    { "source": "Hacker News", "headline": "OpenAI、新しい推論モデルを公開" }
  ]
}
```

| 項目 | 内容 | 制限 |
| --- | --- | --- |
| `version` | 形式のバージョン。項目を変えたら上げる | `1` |
| `generatedAt` | 作成日時（ISO 8601） | |
| `items[].source` | ソース名 | 20文字以内 |
| `items[].headline` | 日本語の見出し | 40文字以内 |
| `items` | 記事の一覧 | 0〜20件 |

- 全体で16KB以内にする（M5Stack のメモリに収めるため）
- `items` が空なら、M5Stack は「ニュースを取得できませんでした」と表示する
- 検査処理は `src/led/schema.ts` に置き、ジョブと Worker の両方から使う

## ジョブ側

### 手順（AGENTS.md）

- 手順3: `out/summary.md` を作ったあと、`prompts/led.md`（新規） に従って `out/led.json` を作る
  - 入力は `out/summary.md`。要約済みの内容から見出しを作るので、トークンが少なく済み、Discord と内容も揃う
  - 取得自体が失敗したときは、`items` を空にして作る
- 手順4: `npm run notify -- out/summary.md --led out/led.json`
- 「Webhook以外へ外部送信しない」を「Webhook と `LED_ENDPOINT_URL` 以外へ外部送信しない」に変える

### npm run notify

`--led <file>` を追加する。環境変数は `LED_ENDPOINT_URL`（例 `https://news-led.<account>.workers.dev/news`）と `LED_TOKEN`。

| `LED_ENDPOINT_URL` | `--led` | 動き |
| --- | --- | --- |
| あり | あり | JSON を検査して PUT する。不正ならエラー終了 |
| あり | なし | エラー終了（付け忘れに気づけるように） |
| なし | あり | LED には送らず、その旨をログに出す |

- 送信先が1つも設定されていないときのエラーに LED も含める
- `DRY_RUN` のときは送らずに JSON を表示する
- PUT は上書きなので、再実行しても LED 側は重複しない

### npm run digest（#15）

要約のあとに `prompts/led.md` で LLM をもう1回呼び、notify と同じ処理で送る。

## Worker

`worker/` に置く（専用の package.json と wrangler の設定を持つ）。デプロイは手元から `npx wrangler deploy` で行う。

| | 認証 | 動き |
| --- | --- | --- |
| `PUT /news` | `Authorization: Bearer <LED_TOKEN>` | JSON を検査し、KV の `latest` に保存して 204 を返す |
| `GET /news` | なし | `latest` を返す。まだ無ければ 404 |

- `LED_TOKEN` は `wrangler secret put LED_TOKEN` で登録し、比較は定数時間で行う
- 検査に通らなければ 400、16KB を超えたら 413 を返す
- GET に認証を付けない理由: 中身は公開ニュースの要約だけで、M5Stack にキーを書き込まずに済む
- KV は反映まで最大60秒ほどかかるが、更新は1日1回なので問題にしない
- Cloudflare の API トークンはデプロイする手元でだけ使い、ジョブには渡さない

### LED_TOKEN が漏れた場合

- できるのは表示内容の上書きだけ。形と長さは Worker が検査する。ほかの Cloudflare リソースには触れない
- KV の無料枠（書き込みは1日1,000回）を使い切られる可能性はある
- 対処は `wrangler secret put` での差し替えと、ジョブ側の環境変数の更新。定期的なローテはしない

## M5Stack 側

- 起動時と1時間ごとに `GET /news` する
- ArduinoJson で読み、M5GFX の日本語フォントで表示する
- サーバー証明書は ESP32 の CA バンドルで検証する
- 取得に失敗したら、前回の内容を表示し続ける
- `generatedAt` も表示して、更新が止まったことに気づけるようにする

## 未決事項

- Routines の実行環境が送信先を許可リストで絞っている場合、Worker のドメインを許可する必要がある
- M5Stack のファームウェアをこのリポジトリに置くか
- 表示する件数と文字数（上の制限は仮の値）

## 作業の順番

1. JSON の検査処理と Worker
2. `prompts/led.md` と `npm run notify` の `--led`
3. AGENTS.md / README / docs/claude-routines.md / .env.example
4. M5Stack のファームウェア
