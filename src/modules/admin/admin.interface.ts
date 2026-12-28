import type { ObjectId } from "mongodb";
import type {
  ListingStatus,
  OrderStatus,
  PageOptions,
  SellerListingDocument,
  SellerOrderDocument,
  SellerUserDocument,
} from "../seller/seller.interface.js";

export type SellerApplicationStatus = "pending" | "approved" | "rejected";
export type OrderPaymentStatus = "unpaid" | "paid" | "failed" | "refunded";
export type PaymentRecordStatus = "pending" | "paid" | "failed" | "refunded";
export type AdminRole = "seller" | "admin";

export type SellerStatusFilter = "pending" | "approved" | "rejected";
export type UserStatusFilter = "active" | "banned";
export type AdminListingSort = "newest" | "oldest" | "price_asc" | "price_desc";

export interface AdminUserDocument extends SellerUserDocument {
  _id: ObjectId | string;
  emailVerified?: boolean;
  wishlist?: string[];
  createdAt?: Date;
}

export interface CategoryDocument {
  _id: ObjectId;
  name: string;
  slug: string;
  description: string;
  image: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface AdminListingDocument extends SellerListingDocument {
  rejectReason?: string;
}

export type AdminOrderDocument = SellerOrderDocument;

export interface PaymentDocument {
  _id: ObjectId;
  orderId: ObjectId | string;
  transactionId: string;
  amount: number;
  method: string;
  status: PaymentRecordStatus;
  gatewayResponse?: unknown;
  createdAt: Date;
  updatedAt?: Date;
}

export interface AdminSellerApplicationDocument {
  _id: ObjectId;
  userId: ObjectId | string;
  businessName: string;
  businessDescription: string;
  nidOrDocument: string;
  status: SellerApplicationStatus;
  reviewedBy: ObjectId | string | null;
  reviewedAt: Date | null;
  rejectReason?: string;
  createdAt: Date;
}

export interface AdminUserListQuery extends PageOptions {
  search?: string;
  role?: string;
  status?: UserStatusFilter;
}

export interface AdminApplicationListQuery extends PageOptions {
  status?: SellerApplicationStatus;
}

export interface AdminSellerListQuery extends PageOptions {
  sellerStatus?: SellerStatusFilter;
  search?: string;
}

export interface AdminListingListQuery extends PageOptions {
  search?: string;
  status?: ListingStatus;
  categoryId?: string;
  sort: AdminListingSort;
}

export interface AdminCategoryListQuery extends PageOptions {
  search?: string;
  isActive?: boolean;
}

export interface AdminOrderListQuery extends PageOptions {
  search?: string;
  status?: OrderStatus;
  paymentStatus?: OrderPaymentStatus;
  from?: Date;
  to?: Date;
}

export interface AdminTransactionListQuery extends PageOptions {
  search?: string;
  status?: PaymentRecordStatus;
  method?: string;
}

export interface AdminReviewListQuery extends PageOptions {
  rating?: number;
  listingId?: string;
}

export interface BanUserInput {
  isBanned: boolean;
}

export interface PromoteUserInput {
  role: AdminRole;
}

export interface SellerStatusUpdateInput {
  action: "suspend" | "reinstate";
}

export interface ApplicationReviewInput {
  action: "approve" | "reject";
  rejectReason?: string;
}

export interface ListingFeatureInput {
  isFeatured: boolean;
}

export interface ListingRejectInput {
  reason?: string;
}

export interface CategoryInput {
  name: string;
  slug?: string;
  description: string;
  image: string;
  isActive: boolean;
}

export type CategoryUpdateInput = Partial<CategoryInput>;
