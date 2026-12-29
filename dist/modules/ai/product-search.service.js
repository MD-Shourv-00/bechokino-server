import { ObjectId } from "mongodb";
import { getDatabase } from "../../config/db.js";
const PUBLIC_LISTING_FILTER = {
    status: "active",
    isDeleted: { $ne: true },
};
const DEFAULT_SEARCH_LIMIT = 12;
const MAX_SEARCH_LIMIT = 20;
const CANDIDATE_FETCH_MULTIPLIER = 4;
const MAX_CANDIDATE_DESCRIPTION_LENGTH = 300;
function idString(id) {
    return id instanceof ObjectId ? id.toHexString() : id;
}
function toIso(value) {
    return value instanceof Date ? value.toISOString() : null;
}
function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function isCondition(value) {
    return (value === "new" ||
        value === "like-new" ||
        value === "used" ||
        value === "refurbished");
}
function buildPublicFilter(filters) {
    const conditions = [PUBLIC_LISTING_FILTER];
    const keywords = (filters.keywords ?? [])
        .map((keyword) => keyword.trim())
        .filter((keyword) => keyword.length > 0);
    if (keywords.length > 0) {
        conditions.push({
            $or: keywords.flatMap((keyword) => {
                const pattern = new RegExp(escapeRegex(keyword), "i");
                return [{ title: pattern }, { description: pattern }];
            }),
        });
    }
    if (filters.categoryId && /^[\da-f]{24}$/i.test(filters.categoryId)) {
        conditions.push({ categoryId: new ObjectId(filters.categoryId) });
    }
    if (typeof filters.minPrice === "number") {
        conditions.push({ price: { $gte: filters.minPrice } });
    }
    if (typeof filters.maxPrice === "number") {
        conditions.push({ price: { $lte: filters.maxPrice } });
    }
    if (isCondition(filters.condition)) {
        conditions.push({ condition: filters.condition });
    }
    if (filters.location) {
        conditions.push({
            location: {
                $regex: escapeRegex(filters.location),
                $options: "i",
            },
        });
    }
    return conditions.length === 1 ? conditions[0] : { $and: conditions };
}
function scoreCandidate(listing, keywords) {
    if (keywords.length === 0) {
        return 0;
    }
    const title = listing.title.toLowerCase();
    const description = listing.description.toLowerCase();
    let score = 0;
    for (const keyword of keywords) {
        const needle = keyword.toLowerCase();
        if (needle.length === 0)
            continue;
        if (title.includes(needle)) {
            score += 4;
        }
        else if (description.includes(needle)) {
            score += 2;
        }
    }
    return score;
}
function toCandidate(listing, categoryNames) {
    const categoryId = idString(listing.categoryId);
    const description = listing.description.length > MAX_CANDIDATE_DESCRIPTION_LENGTH
        ? `${listing.description.slice(0, MAX_CANDIDATE_DESCRIPTION_LENGTH)}...`
        : listing.description;
    return {
        id: idString(listing._id),
        title: listing.title.trim(),
        description: description.trim(),
        price: listing.price,
        condition: listing.condition,
        location: listing.location.trim(),
        categoryName: categoryNames.get(categoryId) ?? "",
        isFeatured: listing.isFeatured === true,
        createdAt: toIso(listing.createdAt),
    };
}
function safeImageUrl(images) {
    if (!Array.isArray(images)) {
        return "";
    }
    const first = images.find((image) => typeof image === "string" &&
        /^(https:\/\/|\/(?!\/))\S+$/i.test(image.trim()));
    return first ? first.trim() : "";
}
export async function listActiveAiCategories() {
    const rows = await getDatabase()
        .collection("categories")
        .find({ isActive: true })
        .toArray();
    return rows.map((category) => ({
        id: idString(category._id),
        name: category.name,
        slug: category.slug ?? "",
    }));
}
/**
 * Searches only public listings (status `active` and not soft-deleted) using
 * title/description keywords, category, price range, condition and location.
 */
export async function searchPublicProducts(filters, categories) {
    const limit = Math.min(MAX_SEARCH_LIMIT, Math.max(1, filters.limit ?? DEFAULT_SEARCH_LIMIT));
    const keywords = (filters.keywords ?? [])
        .map((keyword) => keyword.trim())
        .filter((keyword) => keyword.length > 0);
    const collection = getDatabase().collection("listings");
    const rows = await collection
        .find(buildPublicFilter(filters))
        .sort({ isFeatured: -1, createdAt: -1 })
        .limit(limit * CANDIDATE_FETCH_MULTIPLIER)
        .toArray();
    const categoryNames = new Map(categories.map((category) => [category.id, category.name]));
    return rows
        .map((listing, index) => ({
        listing,
        index,
        score: scoreCandidate(listing, keywords),
    }))
        .sort((left, right) => {
        if (right.score !== left.score) {
            return right.score - left.score;
        }
        return left.index - right.index;
    })
        .slice(0, limit)
        .map(({ listing }) => toCandidate(listing, categoryNames));
}
/**
 * Re-loads every selected listing from MongoDB with the public visibility
 * filter so client-facing product data can never come from model output.
 */
export async function findPublicProductsByIds(ids) {
    const uniqueIds = Array.from(new Set(ids)).filter((id) => /^[\da-f]{24}$/i.test(id));
    if (uniqueIds.length === 0) {
        return [];
    }
    const objectIds = uniqueIds.map((id) => new ObjectId(id));
    const rows = await getDatabase()
        .collection("listings")
        .find({
        ...PUBLIC_LISTING_FILTER,
        _id: { $in: objectIds },
    })
        .toArray();
    const byId = new Map(rows.map((row) => [idString(row._id), row]));
    const products = [];
    for (const id of uniqueIds) {
        const listing = byId.get(id);
        if (!listing) {
            continue;
        }
        products.push({
            id: idString(listing._id),
            title: listing.title.trim(),
            price: listing.price,
            image: safeImageUrl(listing.images),
            condition: listing.condition,
            location: listing.location.trim(),
        });
    }
    return products;
}
