import "server-only";

export type OpenAIMessage = {
  role: "system" | "user" | "assistant";
  content:
    | string
    | Array<
        | { type: "text"; text: string }
        | { type: "image_url"; image_url: { url: string; detail: "high" } }
      >;
};

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string,
  ) {
    super(message);
  }
}

const requestWindows = new Map<string, { startedAt: number; count: number }>();
const maxRequestsPerMinute = 30;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function rateLimitResponse(request: Request): Response | null {
  const address =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "local";
  const now = Date.now();
  let window = requestWindows.get(address);
  if (!window || now - window.startedAt >= 60_000) {
    window = { startedAt: now, count: 0 };
    requestWindows.set(address, window);
  }
  window.count += 1;
  if (window.count <= maxRequestsPerMinute) return null;

  return Response.json(
    { error: "Too many AI requests. Please wait a minute and try again." },
    { status: 429, headers: { "Retry-After": "60" } },
  );
}

export function errorResponse(error: unknown): Response {
  if (error instanceof ApiError) {
    return Response.json(
      { error: error.message, ...(error.code ? { code: error.code } : {}) },
      { status: error.status },
    );
  }
  console.error("Next.js API route error:", error);
  return Response.json(
    { error: "The AI service encountered an unexpected error. Check the Next.js server logs." },
    { status: 500 },
  );
}

export async function requestOpenAI(
  messages: OpenAIMessage[],
  options: { model?: string; json?: boolean; maxCompletionTokens?: number } = {},
): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new ApiError(503, "OpenAI is not configured. Add OPENAI_API_KEY to the server environment.");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60_000);
  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: options.model || process.env.OPENAI_MODEL || "gpt-4o-mini",
        messages,
        max_completion_tokens: options.maxCompletionTokens || 700,
        ...(options.json ? { response_format: { type: "json_object" } } : {}),
      }),
      signal: controller.signal,
    });
    const result: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      console.error(`OpenAI request failed with HTTP ${response.status}.`);
      throw new ApiError(502, `OpenAI request failed (HTTP ${response.status}). Verify the key, model, and API account.`);
    }

    const choices =
      isRecord(result) && Array.isArray(result.choices) ? result.choices : [];
    const first = choices[0];
    const message = isRecord(first) && isRecord(first.message) ? first.message : null;
    const content = message?.content;
    if (typeof content !== "string" || !content.trim()) {
      throw new ApiError(502, "OpenAI returned an empty response.");
    }
    return content.trim();
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof Error && error.name === "AbortError") {
      throw new ApiError(504, "The OpenAI request timed out. Please try again.");
    }
    console.error("Could not reach OpenAI:", error);
    throw new ApiError(502, "Could not reach OpenAI. Check the server network connection and try again.");
  } finally {
    clearTimeout(timeout);
  }
}

export function parseModelJson(content: string, field: string): Record<string, unknown> {
  let result: unknown;
  try {
    result = JSON.parse(content);
  } catch {
    throw new ApiError(502, "OpenAI returned an invalid structured response.");
  }
  if (!isRecord(result) || typeof result[field] !== "string" || !result[field].trim()) {
    throw new ApiError(502, `OpenAI response did not include ${field}.`);
  }
  return result;
}
