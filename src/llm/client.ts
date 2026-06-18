import Anthropic from "@anthropic-ai/sdk";

// 브라우저에서 Claude를 직접 호출한다. (서버 없음)
// 키는 .env의 CLAUDE_API_KEY → Vite envPrefix로 import.meta.env에 노출.
const API_KEY =
  import.meta.env.CLAUDE_API_KEY ?? import.meta.env.VITE_CLAUDE_API_KEY ?? "";

export const HAS_KEY = !!API_KEY;
export const MODEL = import.meta.env.VITE_CLAUDE_MODEL ?? "claude-opus-4-8";
const TIMEOUT_MS = 30000;

const client = HAS_KEY
  ? new Anthropic({ apiKey: API_KEY, dangerouslyAllowBrowser: true })
  : null;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, rej) => setTimeout(() => rej(new Error("LLM timeout")), ms)),
  ]);
}

export interface ToolDef {
  name: string;
  description: string;
  input_schema: Anthropic.Tool.InputSchema;
}

/** tool_choice로 구조화 출력을 강제하고, 첫 tool_use 입력을 반환한다. */
export async function toolCall<T = any>(opts: {
  system: string;
  user: string;
  tool: ToolDef;
  maxTokens?: number;
}): Promise<T> {
  if (!client) throw new Error("no-key");
  const res = await withTimeout(
    client.messages.create({
      model: MODEL,
      max_tokens: opts.maxTokens ?? 2048,
      tools: [opts.tool],
      tool_choice: { type: "tool", name: opts.tool.name },
      system: opts.system,
      messages: [{ role: "user", content: opts.user }],
    }),
    TIMEOUT_MS,
  );
  const block = res.content.find((b) => b.type === "tool_use") as
    | Anthropic.ToolUseBlock
    | undefined;
  if (!block) throw new Error("no tool_use in response");
  return block.input as T;
}
