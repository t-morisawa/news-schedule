# AIニュース要約ルール

`npm run scrape` が出力するJSONを読み、日本語のMarkdownダイジェストを作る。
出力はダイジェスト本文のみとし、前置きや補足は付けない。

## 入力JSON

- `timestamp`: 取得日時（JST）
- `sources[]`: ソースごとの結果（この順に出力する）
  - `label`: ソース名
  - `error`: 取得エラー。なければ `null`
  - `articles[]`: `title` / `url` / `bodyText` / `points` / `comments` / `author` / `tags`（無い項目もある）

## 要約ルール

- 各記事の `bodyText` を読み、日本語で3〜5文に要約する。英語記事も日本語にする
- `bodyText` が空の記事は、要約の代わりに「本文取得失敗」と書く
- TLDR AI / The Neuron はニュースレター1号分。主要トピックをまとめて要約する
- The Rundown AI は日本語300〜400字で要約する
- GitHub Trending はリポジトリ名と説明の日本語サマリのみ。リンクは載せず、セクション全体で300字程度にする
- `error` があるソースは `> ⚠️ 取得エラー: {error}`、記事0件のソースは `> AI関連の記事は見つかりませんでした` と書く

## 出力形式

````markdown
📰 **AIトレンドまとめ** ({timestamp})
合計 {記事数} 件 / {ソース数}ソース

## {label} ({件数})
- [{title}]({url})  _{points}pt · 💬{comments} · @{author} · #{tag1} #{tag2}_
  {日本語要約}

## GitHub Trending ({件数})
- **{owner/repo}** — {日本語サマリ}
````

- メタ情報（pt / コメント数 / 著者 / 先頭3つまでのタグ）は値があるものだけを ` · ` 区切りで並べる。1つも無ければ `_..._` ごと省略する
