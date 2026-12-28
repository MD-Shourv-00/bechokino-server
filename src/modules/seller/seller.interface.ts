import type { ObjectId } from "mongodb";

export type ListingCondition = "new" | "like-new" | "used" | "refurbished";
export type ListingStatus = "pending" | "approved" | "active" | "rejected" | "sold";
export type OrderStatus =
  | "pending"
  | "confirmed"
  | "shipped"
  | "delivered"
  | "cancelled"
  | "refunded";

export interface SellerListingDocument {
  _id: ObjectId;
  sellerId: ObjectId | string;
  title: string;
  description: string;
  images: string[];
  price: number;
  categoryId: ObjectId;
  condition: ListingCondition;
  location: string;
  status: ListingStatus;
  isFeatured: boolean;
  views: number;
  isDeleted?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface SellerUserDocument {
  _id: ObjectId | string;
  name?: string;
  email?: string;
  image?: string | null;
  role?: string;
  sellerStatus?: string | null;
  isBan?: boolean;
  isBanned?: boolean;
  phone?: string;
  address?: string;
  businessName?: string;
  businessDescription?: string;
  updatedAt?: Date;
}

export interface SellerOrderDocument {
  _id: ObjectId | string;
  sellerId: ObjectId | string;
  buyerId: ObjectId | string;
  listingId: ObjectId | string;
  amount: number;
  status: OrderStatus;
  paymentStatus: "unpaid" | "paid" | "failed" | "refunded";
  shippingAddress?: unknown;
  stripeSessionId?: string;
  createdAt: Date;
  updatedAt?: Date;
}

export interface ListingInput {
  title: string;
  description: string;
  images: string[];
  price: number;
  categoryId: string;
  condition: ListingCondition;
  location: string;
}

export interface ListingUpdateInput {
  title?: string;
  description?: string;
  images?: string[];
  price?: number;
  categoryId?: string;
  condition?: ListingCondition;
  location?: string;
}

export interface SellerProfileUpdateInput {
  businessName?: string;
  businessDescription?: string;
  phone?: string;
  address?: string;
}

export interface PageOptions {
  page: number;
  limit: number;
}

export interface PageMeta extends PageOptions {
  total: number;
  totalPages: number;
}
