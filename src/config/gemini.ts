import { GoogleGenAI, type Content, type Schema } from "@google/genai";
import { ApiError } from "../utils/api-error.js";

const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
const DEFAULT_TIMEOUT_MS = 20_000;

let geminiClient: GoogleGenAI | null = null;

function getGeminiApiKey(): string {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new ApiError(503, "AI assistant is not configured.");
  }
  return apiKey;
}

export function getGeminiModel(): string {
  return process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
}

function getGeminiClient(): GoogleGenAI {
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({ apiKey: getGeminiApiKey() });
  }
  return geminiClient;
}

export interface GeminiJsonRequest {
  systemInstruction: string;
  contents: Content[];
  responseSchema: Schema;
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
}

function isTimeoutError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }
  return /timeout|abort/i.test(`${error.name} ${error.message}`);
}

/**
 * Calls Gemini with a strict JSON response schema and returns the parsed JSON.
 * The API key never leaves the server, and upstream errors are converted to
 * safe ApiError messages without exposing provider details or stack traces.
 */
export async function generateGeminiJson(
  request: GeminiJsonRequest,
): Promise<unknown> {
  const timeoutMs = request.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await getGeminiClient().models.generateContent({
      model: getGeminiModel(),
      contents: request.contents,
      config: {
        systemInstruction: request.systemInstruction,
        responseMimeType: "application/json",
        responseSchema: request.responseSchema,
        temperature: request.temperature ?? 0.2,
        maxOutputTokens: request.maxOutputTokens ?? 2048,
        abortSignal: controller.signal,
        httpOptions: { timeout: timeoutMs },
      },
    });

    const text = response.text?.trim();
    if (!text) {
      throw new ApiError(
        502,
        "The AI assistant returned an empty response. Please try again.",
      );
    }

    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new ApiError(
        502,
        "The AI assistant returned an invalid response. Please try again.",
      );
    }
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }

    if (controller.signal.aborted || isTimeoutError(error)) {
      throw new ApiError(
        504,
        "The AI assistant took too long to respond. Please try again.",
      );
    }

    console.error("Gemini request failed.");
    throw new ApiError(
      502,
      "The AI assistant is temporarily unavailable. Please try again.",
    );
  } finally {
    clearTimeout(timeoutHandle);
  }
}
