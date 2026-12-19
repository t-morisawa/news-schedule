import { inspectFeedText } from "./schema.js";

// ニュースフィードをWorkerへPUTする送信処理。
// 送信前にバイト数・JSON・形の検査を行い、一つでも落ちたらErrorを投げる(部分送信しない)。
export type FeedTarget = Readonly<{
  endpointUrl?: string;
  token?: string;
}>;

export async function publishFeed(target: FeedTarget, jsonText: string): Promise<void> {
  const result = inspectFeedText(jsonText);
  if (!result.ok) {
    throw new Error(`フィードの検査に失敗しました:\n- ${result.errors.join("\n- ")}`);
  }
  if (!target.endpointUrl) throw new Error("FEED_ENDPOINT_URLが設定されていません");
  if (!target.token) throw new Error("FEED_TOKENが設定されていません");

  const res = await fetch(target.endpointUrl, {
    method: "PUT",
    headers: {
      authorization: `Bearer ${target.token}`,
      "content-type": "application/json",
    },
    body: jsonText,
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`フィードのアップロードに失敗しました: ${res.status} ${res.statusText} ${body}`);
  }
}
