export interface CategoryDto {
  id: string;
  name: string;
  slug: string;
  description: string;
  image: string;
  isActive: boolean;
  createdAt: string | null;
  updatedAt: string | null;
  listingCount: number;
}
