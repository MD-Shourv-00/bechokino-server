import { ApiError } from "../../utils/api-error.js";
import type { AiChatInput, AiHistoryMessage, AiHistoryRole } from "./ai.interface.js";

export const MAX_AI_MESSAGE_LENGTH = 1000;
const MAX_HISTORY_MESSAGES = 10;
const MAX_HISTORY_MESSAGE_LENGTH = 2000;
const MAX_CONVERSATION_ID_LENGTH = 80;

const CHAT_BODY_FIELDS = new Set(["message", "conversationId", "history"]);
const HISTORY_FIELDS = new Set(["role", "content"]);
const HISTORY_ROLES: readonly AiHistoryRole[] = ["user", "assistant"];

function asRecord(value: unknown, message: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ApiError(400, message);
  }
  return value as Record<string, unknown>;
}

function rejectUnknownFields(
  record: Record<string, unknown>,
  allowedFields: Set<string>,
  prefix = "",
): void {
  const unknownField = Object.keys(record).find((key) => !allowedFields.has(key));
  if (unknownField) {
    throw new ApiError(400, `Field '${prefix}${unknownField}' is not allowed.`);
  }
}

function readConversationId(value: unknown): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value !== "string") {
    throw new ApiError(400, "conversationId must be a string.");
  }
  const normalized = value.trim();
  if (normalized.length === 0) {
    return undefined;
  }
  if (
    normalized.length > MAX_CONVERSATION_ID_LENGTH ||
    !/^[A-Za-z0-9_-]+$/.test(normalized)
  ) {
    throw new ApiError(
      400,
      `conversationId must be 1-${MAX_CONVERSATION_ID_LENGTH} letters, numbers, hyphens or underscores.`,
    );
  }
  return normalized;
}

function readHistory(value: unknown): AiHistoryMessage[] {
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value)) {
    throw new ApiError(400, "history must be an array.");
  }
  if (value.length > MAX_HISTORY_MESSAGES) {
    throw new ApiError(
      400,
      `history must contain at most ${MAX_HISTORY_MESSAGES} messages.`,
    );
  }

  return value.map((entry, index) => {
    const record = asRecord(entry, `history[${index}] must be an object.`);
    rejectUnknownFields(record, HISTORY_FIELDS, `history[${index}].`);

    const role = record.role;
    if (typeof role !== "string" || !HISTORY_ROLES.includes(role as AiHistoryRole)) {
      throw new ApiError(400, `history[${index}].role must be 'user' or 'assistant'.`);
    }

    const content = record.content;
    if (typeof content !== "string") {
      throw new ApiError(400, `history[${index}].content must be a string.`);
    }
    const normalized = content.trim();
    if (normalized.length < 1 || normalized.length > MAX_HISTORY_MESSAGE_LENGTH) {
      throw new ApiError(
        400,
        `history[${index}].content must be between 1 and ${MAX_HISTORY_MESSAGE_LENGTH} characters.`,
      );
    }

    return { role: role as AiHistoryRole, content: normalized };
  });
}

export function parseAiChatBody(value: unknown): AiChatInput {
  const record = asRecord(value, "Request body must be a JSON object.");
  rejectUnknownFields(record, CHAT_BODY_FIELDS);

  const message = record.message;
  if (typeof message !== "string") {
    throw new ApiError(400, "message must be a string.");
  }
  const normalizedMessage = message.trim();
  if (
    normalizedMessage.length < 1 ||
    normalizedMessage.length > MAX_AI_MESSAGE_LENGTH
  ) {
    throw new ApiError(
      400,
      `message must be between 1 and ${MAX_AI_MESSAGE_LENGTH} characters.`,
    );
  }

  const conversationId = readConversationId(record.conversationId);
  const history = readHistory(record.history);

  return {
    message: normalizedMessage,
    ...(conversationId ? { conversationId } : {}),
    history,
  };
}
