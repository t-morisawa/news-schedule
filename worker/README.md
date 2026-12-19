# news-feed Worker

ニュースフィード(JSON)を1件だけ保持して配信する Cloudflare Worker。
形式の定義と検査は [`../src/feed/schema.ts`](../src/feed/schema.ts)(ジョブ側と共有)に一本化しています。

```
news-schedule ジョブ ── PUT /news(FEED_TOKEN)──▶ このWorker ──▶ KV("latest"キーに上書き)
購読側(例: M5Stackティッカー) ── GET /news ─────▶ このWorker
```

| メソッド | 認証 | 動き |
| --- | --- | --- |
| `PUT /news` | `Authorization: Bearer <FEED_TOKEN>` | JSON を検査し、KV の `latest` に保存して **204**。不正なら **400**、32KB超えたら **413** |
| `GET /news` | なし | `latest` を返す。まだ無ければ **404** |

GET に認証を付けない理由: 中身は公開ニュースの要約だけで、購読側にキーを持たせずに済むため。

## 初回セットアップ(手元で1回だけ)

Cloudflare の API トークンはデプロイする手元でのみ使い、定期ジョブには渡さないこと。

```bash
cd worker
npm install
npx wrangler login

# KV名前空間を作成し、表示される id を wrangler.toml の id に貼り付ける
npx wrangler kv namespace create NEWS_KV

# 送信トークンを登録(長めのランダム文字列。例: openssl rand -hex 32)
npx wrangler secret put FEED_TOKEN

# デプロイ
npm run deploy
```

## 動作確認

```bash
# 読み込み(未投入時は404)
curl -s https://news-feed.<account>.workers.dev/news

# 書き込み(成功時204)
curl -sX PUT https://news-feed.<account>.workers.dev/news \
  -H "Authorization: Bearer $FEED_TOKEN" \
  -H "Content-Type: application/json" \
  --data-binary @out/feed.json
```

## ローカル開発

```bash
echo 'FEED_TOKEN=dev-token' > .dev.vars   # gitignore済み
npm run dev                                # http://localhost:8787 で起動(KVはローカル模擬)
```

## 運用メモ

- **FEED_TOKEN が漏れた場合**: できるのはフィードの上書きだけ(形と長さはWorkerが検査)。対処は `wrangler secret put FEED_TOKEN` の差し替えとジョブ側環境変数の更新。定期的なローテはしない
- KV の反映まで最大60秒ほどかかるが、更新は1日1回なので問題にしない
- 形式を変えるときは `schema.ts` の `FEED_VERSION` を上げると同時にこのREADMEの表も更新する
