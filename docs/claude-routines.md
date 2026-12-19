# Claude Code Routines で動かす

[claude.ai/code/routines](https://claude.ai/code/routines) で **New routine** を作成し、以下を設定する。

| 項目 | 推奨値 |
| --- | --- |
| Repository | `<your-account>/news-schedule` |
| Trigger | Schedule（例: 毎日 09:00 JST） |
| Environment | `DISCORD_WEBHOOK_URL` / `SLACK_WEBHOOK_URL` / `FEED_ENDPOINT_URL`・`FEED_TOKEN` のうち使うものを Secret として登録（Webhookかフィードの最低1つ） |
| Connectors | 不要 |
| Allow unrestricted branch pushes | OFF（プッシュしない） |

プロンプト:

```
リポジトリの AGENTS.md にある「定期ジョブ: AIニュースダイジェスト」を手順4の通知まで実行してください。
```

手順の中身は [`AGENTS.md`](../AGENTS.md) と [`prompts/summarize.md`](../prompts/summarize.md)・[`prompts/feed.md`](../prompts/feed.md) にあるので、
手順を変えたいときもルーティン側のプロンプトを編集する必要はない。

ルーティン詳細ページの **Run now** で即時実行できる。Webhook に通知が届く、または `GET /news` で新しいフィードが返れば成功（両方使う場合は両方）。

## 補足

- Routines のサンドボックスはプロキシ経由でしか外部に出られないため、`HTTPS_PROXY` などの環境変数を検出すると Playwright の通信が Node.js の fetch 経由に切り替わる（`src/browser.ts`）
- `/opt/pw-browsers/chromium` にプリインストール済みの Chromium がある場合はそちらを優先して使う（`npx playwright install` で入るリビジョンと食い違って起動に失敗することがあるため）
- Routines の実行環境が送信先を許可リストで絞っている場合は、Worker のドメイン（例: `news-feed.<account>.workers.dev`）を許可する
