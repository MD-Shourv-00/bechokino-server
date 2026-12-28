import { ObjectId } from "mongodb";
import { getDatabase } from "../../config/db.js";
import type { CategoryDocument } from "../admin/admin.interface.js";
import type { CategoryDto } from "./categories.interface.js";

function idString(id: ObjectId | string): string {
  return id instanceof ObjectId ? id.toHexString() : id;
}

function toIso(value: Date | undefined | null): string | null {
  return value instanceof Date ? value.toISOString() : null;
}

function categoryDto(category: CategoryDocument): CategoryDto {
  return {
    id: idString(category._id),
    name: category.name,
    slug: category.slug,
    description: category.description ?? "",
    image: category.image ?? "",
    isActive: category.isActive !== false,
    createdAt: toIso(category.createdAt),
    updatedAt: toIso(category.updatedAt),
    listingCount: 0,
  };
}

async function categoryListingCounts(): Promise<Map<string, number>> {
  const rows = await getDatabase()
    .collection("listings")
    .aggregate<{ _id: ObjectId; count: number }>([
      { $match: { isDeleted: { $ne: true } } },
      { $group: { _id: "$categoryId", count: { $sum: 1 } } },
    ])
    .toArray();
  return new Map(rows.map((row) => [idString(row._id), row.count]));
}

export async function listActiveCategories(): Promise<CategoryDto[]> {
  const rows = await getDatabase()
    .collection<CategoryDocument>("categories")
    .find({ isActive: true })
    .toArray();
  const counts = await categoryListingCounts();
  return rows.map((category) => ({
    ...categoryDto(category),
    listingCount: counts.get(idString(category._id)) ?? 0,
  }));
}

export async function listAllCategories(): Promise<CategoryDto[]> {
  const rows = await getDatabase()
    .collection<CategoryDocument>("categories")
    .find({})
    .toArray();
  const counts = await categoryListingCounts();
  return rows.map((category) => ({
    ...categoryDto(category),
    listingCount: counts.get(idString(category._id)) ?? 0,
  }));
}
