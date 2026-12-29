import { ObjectId } from "mongodb";
import { getDatabase } from "../../config/db.js";
import { ApiError } from "../../utils/api-error.js";
const RELATED_LISTINGS_LIMIT = 4;
function idString(id) {
    return id instanceof ObjectId ? id.toHexString() : id;
}
function idCandidates(id) {
    if (/^[\da-f]{24}$/i.test(id)) {
        return [new ObjectId(id), id];
    }
    return [id];
}
function toObjectIdOrNull(value) {
    if (value instanceof ObjectId)
        return value;
    return /^[\da-f]{24}$/i.test(value) ? new ObjectId(value) : null;
}
function toIso(value) {
    return value instanceof Date ? value.toISOString() : null;
}
function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function buildFilter(query) {
    const conditions = [
        { status: "active" },
        { isDeleted: { $ne: true } },
    ];
    if (query.q !== undefined) {
        const pattern = new RegExp(escapeRegex(query.q), "i");
        conditions.push({ $or: [{ title: pattern }, { description: pattern }] });
    }
    if (query.categoryId !== undefined) {
        conditions.push({ categoryId: { $in: [new ObjectId(query.categoryId)] } });
    }
    if (query.minPrice !== undefined) {
        conditions.push({ price: { $gte: query.minPrice } });
    }
    if (query.maxPrice !== undefined) {
        conditions.push({ price: { $lte: query.maxPrice } });
    }
    if (query.condition !== undefined) {
        conditions.push({ condition: query.condition });
    }
    if (query.location !== undefined) {
        conditions.push({ location: { $regex: escapeRegex(query.location), $options: "i" } });
    }
    if (query.featured === true) {
        conditions.push({ isFeatured: true });
    }
    return conditions.length === 1 ? conditions[0] : { $and: conditions };
}
function sortSpec(query) {
    switch (query.sort ?? "newest") {
        case "oldest":
            return { createdAt: 1 };
        case "price_asc":
            return { price: 1 };
        case "price_desc":
            return { price: -1 };
        case "popular":
            return { views: -1 };
        case "newest":
        default:
            return { createdAt: -1 };
    }
}
function listingDto(listing) {
    return {
        id: idString(listing._id),
        title: listing.title,
        description: listing.description,
        images: listing.images,
        price: listing.price,
        categoryId: idString(listing.categoryId),
        condition: listing.condition,
        location: listing.location,
        status: "active",
        isFeatured: listing.isFeatured,
        views: listing.views,
        createdAt: toIso(listing.createdAt),
        updatedAt: toIso(listing.updatedAt),
    };
}
export async function listPublicListings(query) {
    const filter = buildFilter(query);
    const sort = sortSpec(query);
    const page = query.page;
    const limit = query.limit;
    const collection = getDatabase().collection("listings");
    const total = await collection.countDocuments(filter);
    const rows = await collection
        .find(filter)
        .sort(sort)
        .skip((page - 1) * limit)
        .limit(limit)
        .toArray();
    const meta = {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
    };
    return {
        items: rows.map(listingDto),
        meta,
    };
}
export async function getPublicListingDetail(listingId) {
    if (!/^[\da-f]{24}$/i.test(listingId)) {
        throw new ApiError(400, "Listing id must be a valid MongoDB id.");
    }
    const db = getDatabase();
    const listings = db.collection("listings");
    const listing = await listings.findOneAndUpdate({
        _id: new ObjectId(listingId),
        status: "active",
        isDeleted: { $ne: true },
    }, { $inc: { views: 1 } }, { returnDocument: "after" });
    if (!listing) {
        throw new ApiError(404, "Listing not found.");
    }
    const sellerIdText = idString(listing.sellerId);
    const sellerIdCandidates = idCandidates(sellerIdText);
    const categoryId = toObjectIdOrNull(listing.categoryId);
    const [categoryDoc, sellerDoc, ratingRows, relatedRows] = await Promise.all([
        categoryId
            ? db
                .collection("categories")
                .findOne({ _id: categoryId })
            : Promise.resolve(null),
        db
            .collection("users")
            .findOne({ _id: { $in: sellerIdCandidates } }),
        db
            .collection("reviews")
            .aggregate([
            { $match: { sellerId: { $in: sellerIdCandidates } } },
            {
                $group: {
                    _id: null,
                    average: { $avg: "$rating" },
                    count: { $sum: 1 },
                },
            },
        ])
            .toArray(),
        categoryId
            ? listings
                .find({
                _id: { $ne: listing._id },
                status: "active",
                isDeleted: { $ne: true },
                categoryId: { $in: [categoryId] },
            })
                .sort({ createdAt: -1 })
                .limit(RELATED_LISTINGS_LIMIT)
                .toArray()
            : Promise.resolve([]),
    ]);
    const category = categoryDoc
        ? {
            id: idString(categoryDoc._id),
            name: categoryDoc.name,
            slug: categoryDoc.slug ?? "",
        }
        : null;
    const ratingRow = ratingRows[0];
    const ratingAverage = ratingRow && typeof ratingRow.average === "number" && Number.isFinite(ratingRow.average)
        ? Math.round(ratingRow.average * 10) / 10
        : null;
    const seller = sellerDoc
        ? {
            id: idString(sellerDoc._id),
            name: sellerDoc.name?.trim() || sellerDoc.businessName?.trim() || "Seller",
            businessName: sellerDoc.businessName?.trim() ?? "",
            image: sellerDoc.image ?? null,
            businessDescription: sellerDoc.businessDescription?.trim() ?? "",
            memberSince: toIso(sellerDoc.createdAt),
            rating: {
                average: ratingAverage,
                count: ratingRow?.count ?? 0,
            },
        }
        : null;
    return {
        ...listingDto(listing),
        views: typeof listing.views === "number" ? listing.views : 1,
        category,
        seller,
        related: relatedRows.map(listingDto),
    };
}
