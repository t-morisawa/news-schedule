import OpenAI from "openai";
import type { Connection, LLM } from "./index.js";

// OpenAI互換のChat Completions APIを使う。接続先の未指定時は OPENAI_BASE_URL、それも無ければOpenAI。
export function createOpenAILLM(model: string, conn: Connection): LLM {
  // OpenCode Go(https://opencode.ai/inference/go/...)は会話ごとの x-opencode-session と
  // 独自User-Agentを要求するため、クライアント生成時に1度だけセッションIDを作って全リクエストに付ける。
  const headers: Record<string, string> = {};
  if (isOpenCodeGo(conn.baseURL)) {
    headers["x-opencode-session"] = crypto.randomUUID();
    headers["user-agent"] = "news-schedule/0.1";
  }
  // Ollama等のローカルサーバーはAPIキー不要なので、未設定ならダミーを渡す
  const client = new OpenAI({
    baseURL: conn.baseURL,
    apiKey: conn.apiKey ?? (process.env.OPENAI_API_KEY || "unused"),
    defaultHeaders: Object.keys(headers).length > 0 ? headers : undefined,
  });
  return {
    name: `openai:${model}`,
    async complete(system, user) {
      // max_tokens はサーバーごとに扱いが違うため指定しない。長い出力でのタイムアウトを避けるためストリーミングで受け取る
      const stream = await client.chat.completions.create({
        model,
        stream: true,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      });
      let text = "";
      let finishReason: string | null = null;
      for await (const chunk of stream) {
        const choice = chunk.choices[0];
        text += choice?.delta?.content ?? "";
        finishReason = choice?.finish_reason ?? finishReason;
      }
      if (finishReason === "length") throw new Error("出力が上限で途切れました");
      return text;
    },
  };
}

function isOpenCodeGo(baseURL: string | undefined): boolean {
  if (!baseURL) return false;
  try {
    const { hostname } = new URL(baseURL);
    return hostname === "opencode.ai" || hostname.endsWith(".opencode.ai");
  } catch {
    return false;
  }
}
