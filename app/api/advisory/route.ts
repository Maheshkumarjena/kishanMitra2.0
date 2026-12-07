import { ApiError, errorResponse, rateLimitResponse, requestOpenAI, parseModelJson, isRecord } from "@/lib/openai";

export const runtime = "nodejs";

const fields = ["nitrogen", "phosphorus", "potassium", "ph", "temperature", "humidity", "rainfall"] as const;

function getNumber(body: Record<string, unknown>, field: (typeof fields)[number]): number {
  const value = body[field];
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new ApiError(400, `${field} must be a finite number.`);
  }
  return value;
}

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

    const values = {
      nitrogen: getNumber(body, "nitrogen"),
      phosphorus: getNumber(body, "phosphorus"),
      potassium: getNumber(body, "potassium"),
      ph: getNumber(body, "ph"),
      temperature: getNumber(body, "temperature"),
      humidity: getNumber(body, "humidity"),
      rainfall: getNumber(body, "rainfall"),
    };
    if (values.ph < 0 || values.ph > 14) throw new ApiError(400, "Soil pH must be between 0 and 14.");
    if (values.humidity < 0 || values.humidity > 100) throw new ApiError(400, "Humidity must be between 0 and 100.");
    if (
      values.nitrogen < 0 ||
      values.phosphorus < 0 ||
      values.potassium < 0 ||
      values.temperature < 0 ||
      values.rainfall < 0
    ) {
      throw new ApiError(400, "Nutrient, temperature, and rainfall values cannot be negative.");
    }

    const content = await requestOpenAI(
      [
        {
          role: "system",
          content:
            'Provide cautious, practical crop and soil guidance based only on the supplied measurements. Do not invent a crop, region, soil type, or exact fertilizer/pesticide dosage. Mention relevant uncertainty and recommend local soil-test or extension advice. Return JSON only in the shape {"recommendation":"..."}',
        },
        { role: "user", content: `Soil and field measurements: ${JSON.stringify(values)}. Suggest sensible next steps.` },
      ],
      { json: true, maxCompletionTokens: 700 },
    );
    const result = parseModelJson(content, "recommendation");
    const recommendation = result.recommendation;
    if (typeof recommendation !== "string") throw new ApiError(502, "OpenAI response did not include recommendation.");
    return Response.json({ recommendation: recommendation.trim() });
  } catch (error) {
    return errorResponse(error);
  }
}
