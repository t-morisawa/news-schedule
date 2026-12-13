import Anthropic from "@anthropic-ai/sdk";
import type { Connection, LLM } from "./index.js";

// 安全上の理由で断られたとき、サーバー側で別モデルに切り替えて再実行できるモデル
const SERVER_FALLBACK_MODELS = new Set([
  "claude-fable-5-2",
  "claude-fable-5-1",
  "claude-opus-5-5",
  "claude-opus-5",
  "claude-sonnet-5-5",
]);

// APIキー未指定なら ANTHROPIC_API_KEY(または ant auth login のプロファイル)で認証する。
export function createAnthropicLLM(model: string, conn: Connection): LLM {
  const client = new Anthropic({ baseURL: conn.baseURL, apiKey: conn.apiKey });
  // fallbacks はClaude API本体の機能なので、プロキシ等を経由するときは付けない
  const useFallback = SERVER_FALLBACK_MODELS.has(model) && new URL(client.baseURL).hostname === "api.anthropic.com";
  return {
    name: `anthropic:${model}`,
    async complete(system, user) {
      const fallback = useFallback
        ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }
        : {};
      // 入出力が長いのでストリーミングで受け取り、HTTPタイムアウトを避ける
      const message = await client.beta.messages
        .stream({
          model,
          max_tokens: 64000,
          system,
          messages: [{ role: "user", content: user }],
          ...fallback,
        })
        .finalMessage();

      if (message.stop_reason === "refusal") {
        throw new Error(`Claudeが応答を拒否しました (${message.stop_details?.category ?? "理由不明"})`);
      }
      if (message.stop_reason === "max_tokens") {
        throw new Error("Claudeの出力が max_tokens で途切れました");
      }
      return message.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    },
  };
}
