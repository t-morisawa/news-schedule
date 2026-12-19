// ニュースフィード配信Worker。
//
// - PUT /news : FEED_TOKEN(Bearer)付きでJSONを受け取り、検査してKVの latest に保存する(上書き)。204を返す
// - GET /news : latest を返す。まだ無ければ404
//
// フィードの形式検査は ../../src/feed/schema.ts (ジョブ側と共有)に一本化している。
// 購読側(M5Stackのティッカーなど)に键を持たせないため、GETには認証を付けない。
// 中身は公開ニュースの要約のみなので公開を許容する。

import { FEED_MAX_BYTES, utf8ByteLength, validateFeed } from "../../src/feed/schema.js";

export interface Env {
  NEWS_KV: KVNamespace;
  FEED_TOKEN?: string; // `wrangler secret put FEED_TOKEN` で登録
}

const KV_KEY = "latest";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const path = new URL(request.url).pathname.replace(/\/+$/, "") || "/";
    if (path !== "/news") {
      return json({ error: "not found" }, 404);
    }
    if (request.method === "GET") {
      return handleGet(env);
    }
    if (request.method === "PUT") {
      return handlePut(request, env);
    }
    return json({ error: "method not allowed" }, 405, { allow: "GET, PUT" });
  },
} satisfies ExportedHandler<Env>;

async function handleGet(env: Env): Promise<Response> {
  const value = await env.NEWS_KV.get(KV_KEY);
  if (value === null) {
    return json({ error: "フィードはまだ公開されていません" }, 404);
  }
  return new Response(value, {
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

async function handlePut(request: Request, env: Env): Promise<Response> {
  if (!env.FEED_TOKEN) {
    // サーバー側の取り違え。トークン未設定のときは受け付けない。
    return json({ error: "サーバーでFEED_TOKENが設定されていません" }, 500);
  }
  const authorization = request.headers.get("authorization") ?? "";
  if (!constantTimeEquals(authorization, `Bearer ${env.FEED_TOKEN}`)) {
    return json({ error: "unauthorized" }, 401);
  }

  const text = await request.text();
  if (utf8ByteLength(text) > FEED_MAX_BYTES) {
    return json({ error: `フィードが${FEED_MAX_BYTES}バイトを超えています` }, 413);
  }

  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return json({ error: "リクエスト本文が有効なJSONではありません" }, 400);
  }

  const result = validateFeed(data);
  if (!result.ok) {
    return json({ error: "フィードの検査に失敗しました", errors: result.errors }, 400);
  }

  // 受け取ったままの本文を保存する(PUTは上書きなので再実行しても重複しない)。
  await env.NEWS_KV.put(KV_KEY, text);
  return new Response(null, { status: 204 });
}

// 定数時間の文字列比較。XORを蓄積して、一致 position や長さをタイミングから推測
// できないようにする。入力はASCII前提(トークンと "Bearer " プレフィックスはASCII)。
function constantTimeEquals(a: string, b: string): boolean {
  const bytesA = new TextEncoder().encode(a);
  const bytesB = new TextEncoder().encode(b);
  const maxLength = Math.max(bytesA.length, bytesB.length);
  let diff = bytesA.length ^ bytesB.length;
  for (let i = 0; i < maxLength; i++) {
    diff |= (bytesA[i] ?? 0) ^ (bytesB[i] ?? 0);
  }
  return diff === 0;
}

function json(body: unknown, status: number, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });
}
