import type { ListingCondition } from "../seller/seller.interface.js";

export type PublicListingSort = "newest" | "price_asc" | "price_desc" | "popular" | "oldest";

export interface PublicListingQuery {
  q?: string;
  categoryId?: string;
  minPrice?: number;
  maxPrice?: number;
  condition?: ListingCondition;
  location?: string;
  sort?: PublicListingSort;
  featured?: boolean;
}

export interface PublicListingDto {
  id: string;
  title: string;
  description: string;
  images: string[];
  price: number;
  categoryId: string;
  condition: ListingCondition;
  location: string;
  status: "active";
  isFeatured: boolean;
  views: number;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface PublicListingCategoryDto {
  id: string;
  name: string;
  slug: string;
}

export interface PublicSellerRatingDto {
  average: number | null;
  count: number;
}

export interface PublicListingSellerDto {
  id: string;
  name: string;
  businessName: string;
  image: string | null;
  businessDescription: string;
  memberSince: string | null;
  rating: PublicSellerRatingDto;
}

export interface PublicListingDetailDto extends PublicListingDto {
  category: PublicListingCategoryDto | null;
  seller: PublicListingSellerDto | null;
  related: PublicListingDto[];
}
