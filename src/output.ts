import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

// outを指定したらファイルへ、未指定なら標準出力へJSONを書く。
export function writeJson(out: string | undefined, data: unknown, tag: string): void {
  const json = JSON.stringify(data, null, 2);
  if (out) {
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, `${json}\n`);
    console.error(`[${tag}] ${out} に書き出しました`);
  } else {
    console.log(json);
  }
}
