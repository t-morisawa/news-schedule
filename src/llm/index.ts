import { createAnthropicLLM } from "./anthropic.js";
import { createOpenAILLM } from "./openai.js";

export type LLM = Readonly<{
  name: string;
  complete: (system: string, user: string) => Promise<string>;
}>;

// 未指定なら各SDKの標準の環境変数(ANTHROPIC_BASE_URL / OPENAI_API_KEY など)を使う
export type Connection = Readonly<{ baseURL?: string; apiKey?: string }>;

// LLM_PROVIDER(anthropic | openai)、LLM_MODEL、LLM_BASE_URL、LLM_API_KEY から使うLLMを決める。
export function createLLM(): LLM {
  const provider = process.env.LLM_PROVIDER || "anthropic";
  const model = process.env.LLM_MODEL || undefined;
  const conn: Connection = {
    baseURL: process.env.LLM_BASE_URL || undefined,
    apiKey: process.env.LLM_API_KEY || undefined,
  };
  switch (provider) {
    case "anthropic":
      return withCleanup(createAnthropicLLM(model ?? "claude-opus-5-5", conn));
    case "openai":
      if (!model) throw new Error("LLM_PROVIDER=openai のときは LLM_MODEL を指定してください");
      return withCleanup(createOpenAILLM(model, conn));
    default:
      throw new Error(`LLM_PROVIDER は anthropic か openai を指定してください: ${provider}`);
  }
}

// 推論モデルが本文に混ぜる <think> ブロックや、全体を囲むコードフェンスを取り除く。
function withCleanup(llm: LLM): LLM {
  return {
    name: llm.name,
    async complete(system, user) {
      const text = (await llm.complete(system, user))
        .replace(/<think>[\s\S]*?<\/think>/g, "")
        .trim()
        .replace(/^```[a-z]*\n([\s\S]*)\n```$/, "$1")
        .trim();
      if (text.length === 0) throw new Error(`${llm.name} の応答が空でした`);
      return text;
    },
  };
}
