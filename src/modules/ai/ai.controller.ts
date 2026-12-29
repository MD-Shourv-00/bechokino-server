import type { RequestHandler } from "express";
import * as aiService from "./ai.service.js";
import { parseAiChatBody } from "./ai.validation.js";

export const chat: RequestHandler = async (request, response) => {
  const input = parseAiChatBody(request.body);
  const result = await aiService.chatWithAssistant(input);

  response.json({
    success: true,
    message: "AI assistant responded.",
    data: result,
  });
};
