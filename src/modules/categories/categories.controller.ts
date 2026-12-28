import type { RequestHandler, Response } from "express";
import * as categoriesService from "./categories.service.js";

function sendSuccess(response: Response, message: string, data: unknown): void {
  response.json({
    success: true,
    message,
    data,
  });
}

export const getCategories: RequestHandler = async (request, response) => {
  const all = request.query.all === "true";
  const data = all
    ? await categoriesService.listAllCategories()
    : await categoriesService.listActiveCategories();
  sendSuccess(response, "Categories loaded.", data);
};
