export type SourceId = "hackernews" | "zenn" | "devto" | "qiita" | "tldr" | "neuron" | "rundown" | "github";

export type Article = Readonly<{
  source: SourceId;
  title: string;
  url: string;
  author?: string;
  points?: number;
  comments?: number;
  publishedAt?: string;
  tags?: ReadonlyArray<string>;
  excerpt?: string;
  bodyText?: string;
}>;

export type SourceResult = Readonly<{
  source: SourceId;
  label: string;
  url: string;
  articles: ReadonlyArray<Article>;
  error?: string;
}>;

// npm run scrape の出力。needsAIFilter のソースはAI関連かどうかの選定が必要。
export type Candidate = Article & Readonly<{ id: string }>;

export type CandidateSource = Readonly<{
  source: SourceId;
  label: string;
  error: string | null;
  needsAIFilter: boolean;
  articles: ReadonlyArray<Candidate>;
}>;

export type Candidates = Readonly<{
  timestamp: string;
  sources: ReadonlyArray<CandidateSource>;
}>;

// npm run fetch-bodies の出力(要約の入力)。
export type CollectedArticles = Readonly<{
  timestamp: string;
  sources: ReadonlyArray<Readonly<{ label: string; error: string | null; articles: ReadonlyArray<Article> }>>;
}>;
