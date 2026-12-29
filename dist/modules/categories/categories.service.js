import { ObjectId } from "mongodb";
import { getDatabase } from "../../config/db.js";
function idString(id) {
    return id instanceof ObjectId ? id.toHexString() : id;
}
function toIso(value) {
    return value instanceof Date ? value.toISOString() : null;
}
function categoryDto(category) {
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
async function categoryListingCounts() {
    const rows = await getDatabase()
        .collection("listings")
        .aggregate([
        { $match: { isDeleted: { $ne: true } } },
        { $group: { _id: "$categoryId", count: { $sum: 1 } } },
    ])
        .toArray();
    return new Map(rows.map((row) => [idString(row._id), row.count]));
}
export async function listActiveCategories() {
    const rows = await getDatabase()
        .collection("categories")
        .find({ isActive: true })
        .toArray();
    const counts = await categoryListingCounts();
    return rows.map((category) => ({
        ...categoryDto(category),
        listingCount: counts.get(idString(category._id)) ?? 0,
    }));
}
export async function listAllCategories() {
    const rows = await getDatabase()
        .collection("categories")
        .find({})
        .toArray();
    const counts = await categoryListingCounts();
    return rows.map((category) => ({
        ...categoryDto(category),
        listingCount: counts.get(idString(category._id)) ?? 0,
    }));
}
