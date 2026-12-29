import { ObjectId } from "mongodb";
import { getDatabase } from "../../config/db.js";
import { ApiError } from "../../utils/api-error.js";
export function idCandidates(id) {
    if (/^[\da-f]{24}$/i.test(id)) {
        return [new ObjectId(id), id];
    }
    return [id];
}
export function idString(id) {
    return id instanceof ObjectId ? id.toHexString() : id;
}
export function idValues(ids) {
    const unique = new Map();
    for (const id of ids) {
        const key = id instanceof ObjectId ? `objectId:${idString(id)}` : `string:${id}`;
        unique.set(key, id);
    }
    return [...unique.values()];
}
export function objectIdValues(ids) {
    const unique = new Map();
    for (const id of ids) {
        if (id instanceof ObjectId) {
            unique.set(id.toHexString(), id);
        }
        else if (/^[\da-f]{24}$/i.test(id)) {
            const objectId = new ObjectId(id);
            unique.set(objectId.toHexString(), objectId);
        }
    }
    return [...unique.values()];
}
export function objectIdFromParam(value, field) {
    if (!/^[\da-f]{24}$/i.test(value)) {
        throw new ApiError(400, `${field} must be a valid MongoDB id.`);
    }
    return new ObjectId(value);
}
export function toIso(value) {
    return value instanceof Date && !Number.isNaN(value.getTime()) ? value.toISOString() : null;
}
export function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
export function pageMeta(page, total) {
    return {
        ...page,
        total,
        totalPages: Math.ceil(total / page.limit),
    };
}
export function startOfRollingYear(date) {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 11, 1));
}
export function rollingMonthKeys(date) {
    const keys = [];
    for (let offset = 11; offset >= 0; offset -= 1) {
        const monthDate = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - offset, 1));
        keys.push(`${monthDate.getUTCFullYear()}-${String(monthDate.getUTCMonth() + 1).padStart(2, "0")}`);
    }
    return keys;
}
export function isUserBanned(user) {
    return user.isBanned === true || user.isBan === true;
}
export function userDto(user) {
    return {
        id: idString(user._id),
        name: user.name ?? "",
        email: user.email ?? "",
        image: user.image ?? null,
        phone: user.phone ?? "",
        address: user.address ?? "",
        role: user.role ?? "",
        sellerStatus: user.sellerStatus ?? null,
        businessName: user.businessName ?? "",
        businessDescription: user.businessDescription ?? "",
        isBanned: isUserBanned(user),
        createdAt: toIso(user.createdAt),
        updatedAt: toIso(user.updatedAt),
    };
}
export function categoryDto(category) {
    return {
        id: idString(category._id),
        name: category.name,
        slug: category.slug,
        description: category.description ?? "",
        image: category.image ?? "",
        isActive: category.isActive !== false,
        createdAt: toIso(category.createdAt),
        updatedAt: toIso(category.updatedAt),
    };
}
export function listingDto(listing) {
    return {
        id: idString(listing._id),
        title: listing.title,
        description: listing.description,
        images: listing.images,
        price: listing.price,
        categoryId: idString(listing.categoryId),
        sellerId: idString(listing.sellerId),
        condition: listing.condition,
        location: listing.location,
        status: listing.status,
        isFeatured: listing.isFeatured === true,
        views: typeof listing.views === "number" ? listing.views : 0,
        isDeleted: listing.isDeleted === true,
        rejectReason: listing.rejectReason ?? null,
        createdAt: toIso(listing.createdAt),
        updatedAt: toIso(listing.updatedAt),
    };
}
export function listingWithRelations(listing, enrichment) {
    return { ...listingDto(listing), ...enrichment };
}
export async function loadListingRelations(listings) {
    const db = getDatabase();
    const sellerIds = idValues(listings.flatMap((listing) => idCandidates(idString(listing.sellerId))));
    const categoryIds = objectIdValues(listings.map((listing) => listing.categoryId));
    const [sellers, categories] = await Promise.all([
        sellerIds.length > 0
            ? db.collection("users").find({ _id: { $in: sellerIds } }).toArray()
            : Promise.resolve([]),
        categoryIds.length > 0
            ? db.collection("categories").find({ _id: { $in: categoryIds } }).toArray()
            : Promise.resolve([]),
    ]);
    const sellersById = new Map(sellers.map((seller) => [idString(seller._id), seller]));
    const categoriesById = new Map(categories.map((category) => [idString(category._id), category]));
    const result = new Map();
    for (const listing of listings) {
        const seller = sellersById.get(idString(listing.sellerId));
        const category = categoriesById.get(idString(listing.categoryId));
        result.set(idString(listing._id), {
            seller: seller
                ? {
                    id: idString(seller._id),
                    name: seller.name ?? "",
                    email: seller.email ?? "",
                    image: seller.image ?? null,
                    businessName: seller.businessName ?? "",
                    isBanned: isUserBanned(seller),
                }
                : null,
            category: category
                ? {
                    id: idString(category._id),
                    name: category.name,
                    slug: category.slug,
                    isActive: category.isActive !== false,
                }
                : null,
        });
    }
    return result;
}
export async function enrichOrders(orders, includeShippingAddress) {
    const db = getDatabase();
    const userIds = idValues([
        ...orders.flatMap((order) => idCandidates(idString(order.buyerId))),
        ...orders.flatMap((order) => idCandidates(idString(order.sellerId))),
    ]);
    const listingIds = objectIdValues(orders.map((order) => order.listingId));
    const [users, listings] = await Promise.all([
        userIds.length > 0
            ? db.collection("users").find({ _id: { $in: userIds } }).toArray()
            : Promise.resolve([]),
        listingIds.length > 0
            ? db
                .collection("listings")
                .find({ _id: { $in: listingIds } })
                .toArray()
            : Promise.resolve([]),
    ]);
    const usersById = new Map(users.map((user) => [idString(user._id), user]));
    const listingsById = new Map(listings.map((listing) => [idString(listing._id), listing]));
    return orders.map((order) => {
        const buyer = usersById.get(idString(order.buyerId));
        const seller = usersById.get(idString(order.sellerId));
        const listing = listingsById.get(idString(order.listingId));
        const response = {
            id: idString(order._id),
            status: order.status,
            paymentStatus: order.paymentStatus,
            amount: order.amount,
            createdAt: toIso(order.createdAt),
            updatedAt: toIso(order.updatedAt),
            buyer: buyer
                ? {
                    id: idString(buyer._id),
                    name: buyer.name ?? "",
                    email: buyer.email ?? "",
                }
                : null,
            seller: seller
                ? {
                    id: idString(seller._id),
                    name: seller.name ?? "",
                    email: seller.email ?? "",
                    businessName: seller.businessName ?? "",
                }
                : null,
            listing: listing
                ? {
                    id: idString(listing._id),
                    sellerId: idString(listing.sellerId),
                    title: listing.title,
                    image: listing.images[0] ?? null,
                    price: listing.price,
                    status: listing.status,
                }
                : null,
        };
        if (includeShippingAddress) {
            response.shippingAddress = order.shippingAddress ?? null;
        }
        return response;
    });
}
export function applicationDto(application) {
    return {
        id: idString(application._id),
        userId: idString(application.userId),
        businessName: application.businessName,
        businessDescription: application.businessDescription,
        nidOrDocument: application.nidOrDocument,
        status: application.status,
        rejectReason: application.rejectReason ?? null,
        reviewedBy: application.reviewedBy ? idString(application.reviewedBy) : null,
        reviewedAt: toIso(application.reviewedAt),
        createdAt: toIso(application.createdAt),
    };
}
export async function enrichApplications(applications) {
    const db = getDatabase();
    const userIds = idValues(applications.flatMap((application) => idCandidates(idString(application.userId))));
    const applicants = userIds.length > 0
        ? await db.collection("users").find({ _id: { $in: userIds } }).toArray()
        : [];
    const applicantsById = new Map(applicants.map((applicant) => [idString(applicant._id), applicant]));
    return applications.map((application) => {
        const applicant = applicantsById.get(idString(application.userId));
        return {
            ...applicationDto(application),
            applicant: applicant
                ? {
                    id: idString(applicant._id),
                    name: applicant.name ?? "",
                    email: applicant.email ?? "",
                    image: applicant.image ?? null,
                    role: applicant.role ?? "",
                    sellerStatus: applicant.sellerStatus ?? null,
                    isBanned: isUserBanned(applicant),
                    businessName: applicant.businessName ?? "",
                    businessDescription: applicant.businessDescription ?? "",
                }
                : null,
        };
    });
}
