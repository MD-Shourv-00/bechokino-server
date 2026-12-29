import type { ListingCondition } from "../seller/seller.interface.js";

export type AiHistoryRole = "user" | "assistant";
export type AiReplyLanguage = "english" | "bangla" | "banglish";

export interface AiHistoryMessage {
  role: AiHistoryRole;
  content: string;
}

export interface AiChatInput {
  message: string;
  conversationId?: string;
  history: AiHistoryMessage[];
}

export interface AiCategoryOption {
  id: string;
  name: string;
  slug: string;
}

export interface AiSearchIntent {
  action: "search";
  language: AiReplyLanguage;
  keywords: string[];
  categoryId: string | null;
  categoryName: string | null;
  minPrice: number | null;
  maxPrice: number | null;
  condition: ListingCondition | null;
  location: string | null;
}

export interface AiDirectReplyIntent {
  action: "clarify" | "reply";
  language: AiReplyLanguage;
  reply: string;
}

export type AiIntent = AiSearchIntent | AiDirectReplyIntent;

export interface ProductSearchFilters {
  keywords?: string[];
  categoryId?: string | null;
  minPrice?: number | null;
  maxPrice?: number | null;
  condition?: ListingCondition | null;
  location?: string | null;
  limit?: number;
}

/**
 * Internal candidate shape used only to ground Gemini prompts. Every field is
 * read from the active MongoDB listing document; no seller PII is included.
 */
export interface AiProductCandidate {
  id: string;
  title: string;
  description: string;
  price: number;
  condition: ListingCondition;
  location: string;
  categoryName: string;
  isFeatured: boolean;
  createdAt: string | null;
}

/** Public product card returned to the client after MongoDB re-validation. */
export interface AiProductCardDto {
  id: string;
  title: string;
  price: number;
  image: string;
  condition: ListingCondition;
  location: string;
}

export interface AiChatResult {
  reply: string;
  products: AiProductCardDto[];
  conversationId?: string;
}
