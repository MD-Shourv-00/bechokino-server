import type { ObjectId } from "mongodb";
import type { PageOptions, SellerOrderDocument, SellerUserDocument } from "../seller/seller.interface.js";

export interface BuyerUserDocument extends SellerUserDocument {
  wishlist?: string[];
}

export interface BuyerReviewDocument {
  _id: ObjectId;
  orderId: ObjectId | string;
  reviewerId: ObjectId | string;
  sellerId: ObjectId | string;
  listingId: ObjectId | string;
  rating: number;
  comment: string;
  createdAt: Date;
}

export interface SellerApplicationDocument {
  _id: ObjectId;
  userId: ObjectId | string;
  businessName: string;
  businessDescription: string;
  nidOrDocument: string;
  status: "pending" | "approved" | "rejected";
  reviewedBy: ObjectId | string | null;
  reviewedAt: Date | null;
  createdAt: Date;
}

export interface CreateReviewInput {
  orderId: string;
  rating: number;
  comment: string;
}

export interface CreateOrderInput {
  listingId: string;
  shippingAddress: string;
}

export interface CreateSellerApplicationInput {
  businessName: string;
  businessDescription: string;
  nidOrDocument: string;
}

export interface BuyerProfileUpdateInput {
  name?: string;
  image?: string;
  phone?: string;
  address?: string;
}

export interface BuyerListResult<T> {
  items: T[];
  meta: PageOptions & {
    total: number;
    totalPages: number;
  };
}

export type BuyerOrderList = BuyerListResult<Record<string, unknown>>;
