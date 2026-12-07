import { ApiError, errorResponse, rateLimitResponse, requestOpenAI, type OpenAIMessage, isRecord } from "@/lib/openai";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const limited = rateLimitResponse(request);
  if (limited) return limited;

  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ApiError(400, "Request body must contain valid JSON.");
    }
    if (!isRecord(body)) throw new ApiError(400, "Request body must be a JSON object.");
    if (typeof body.message !== "string" || !body.message.trim() || body.message.length > 2000) {
      throw new ApiError(400, "Message is required and must be at most 2,000 characters.");
    }

    const language =
      typeof body.language === "string" && /^[A-Za-z-]{2,20}$/.test(body.language) ? body.language : "English";
    const history: OpenAIMessage[] = Array.isArray(body.history)
      ? body.history.slice(-12).flatMap((item): OpenAIMessage[] => {
          if (!isRecord(item) || typeof item.text !== "string" || item.text.length > 2000) return [];
          if (item.role !== "user" && item.role !== "assistant") return [];
          return [{ role: item.role, content: item.text }];
        })
      : [];
    const reply = await requestOpenAI(
      [
        {
          role: "system",
          content: `You are Mitra, a helpful agricultural companion. Give practical, cautious crop and soil guidance. Do not claim certainty about diagnoses, prescribe exact pesticide dosages, or invent local regulations. Ask for missing context when useful and recommend local agricultural experts for high-impact decisions. Reply in ${language}.`,
        },
        ...history,
        { role: "user", content: body.message.trim() },
      ],
      { maxCompletionTokens: 700 },
    );
    return Response.json({ reply });
  } catch (error) {
    return errorResponse(error);
  }
}
