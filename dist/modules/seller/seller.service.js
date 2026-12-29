import { ObjectId } from "mongodb";
import { getDatabase } from "../../config/db.js";
import { ApiError } from "../../utils/api-error.js";
function idCandidates(id) {
    if (/^[\da-f]{24}$/i.test(id)) {
        return [new ObjectId(id), id];
    }
    return [id];
}
function idString(id) {
    return id instanceof ObjectId ? id.toHexString() : id;
}
function idValues(ids) {
    const unique = new Map();
    for (const id of ids) {
        const key = id instanceof ObjectId ? `objectId:${idString(id)}` : `string:${id}`;
        unique.set(key, id);
    }
    return [...unique.values()];
}
function objectIdValues(ids) {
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
function listingIdFromParam(id) {
    if (!/^[\da-f]{24}$/i.test(id)) {
        throw new ApiError(400, "Listing id must be a valid MongoDB id.");
    }
    return new ObjectId(id);
}
function orderIdFromParam(id) {
    if (!/^[\da-f]{24}$/i.test(id)) {
        throw new ApiError(400, "Order id must be a valid MongoDB id.");
    }
    return new ObjectId(id);
}
function toIso(value) {
    return value instanceof Date && !Number.isNaN(value.getTime())
        ? value.toISOString()
        : null;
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
        status: listing.status,
        isFeatured: listing.isFeatured,
        views: listing.views,
        createdAt: toIso(listing.createdAt),
        updatedAt: toIso(listing.updatedAt),
    };
}
function profileDto(user) {
    return {
        id: idString(user._id),
        name: user.name ?? "",
        email: user.email ?? "",
        image: user.image ?? null,
        role: user.role ?? "",
        sellerStatus: user.sellerStatus ?? null,
        businessName: user.businessName ?? "",
        businessDescription: user.businessDescription ?? "",
        phone: user.phone ?? "",
        address: user.address ?? "",
    };
}
function pageMeta(page, total) {
    return {
        ...page,
        total,
        totalPages: Math.ceil(total / page.limit),
    };
}
function listingFilter(seller, status) {
    const filter = {
        sellerId: { $in: idCandidates(seller.id) },
        isDeleted: { $ne: true },
    };
    if (status) {
        filter.status = status;
    }
    return filter;
}
function sellerOrderFilter(seller, status) {
    const filter = {
        sellerId: { $in: idCandidates(seller.id) },
    };
    if (status) {
        filter.status = status;
    }
    return filter;
}
function paidOrderFilter(seller) {
    return {
        sellerId: { $in: idCandidates(seller.id) },
        paymentStatus: "paid",
        status: { $nin: ["cancelled"] },
    };
}
async function requireActiveCategory(categoryId) {
    const id = new ObjectId(categoryId);
    const category = await getDatabase()
        .collection("categories")
        .findOne({ _id: id, isActive: true });
    if (!category) {
        throw new ApiError(400, "The selected category does not exist or is inactive.");
    }
    return id;
}
async function requireOwnedListing(seller, listingId) {
    const listing = await getDatabase()
        .collection("listings")
        .findOne({
        _id: listingIdFromParam(listingId),
        sellerId: { $in: idCandidates(seller.id) },
        isDeleted: { $ne: true },
    });
    if (!listing) {
        throw new ApiError(404, "Listing not found.");
    }
    return listing;
}
function startOfUtcMonth(date) {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}
function startOfRollingYear(date) {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 11, 1));
}
function metaFromList(page, total) {
    return pageMeta(page, total);
}
async function enrichOrderRows(orders, includeShippingAddress) {
    const db = getDatabase();
    const buyerIds = idValues(orders.flatMap((order) => idCandidates(idString(order.buyerId))));
    const listingIds = objectIdValues(orders.map((order) => order.listingId));
    const [buyers, listings] = await Promise.all([
        buyerIds.length > 0
            ? db.collection("users").find({ _id: { $in: buyerIds } }).toArray()
            : Promise.resolve([]),
        listingIds.length > 0
            ? db
                .collection("listings")
                .find({ _id: { $in: listingIds } })
                .project({ title: 1, images: 1, price: 1 })
                .toArray()
            : Promise.resolve([]),
    ]);
    const buyersById = new Map(buyers.map((buyer) => [idString(buyer._id), buyer]));
    const listingsById = new Map(listings.map((listing) => [idString(listing._id), listing]));
    return orders.map((order) => {
        const buyer = buyersById.get(idString(order.buyerId));
        const listing = listingsById.get(idString(order.listingId));
        const response = {
            id: idString(order._id),
            listingId: idString(order.listingId),
            status: order.status,
            paymentStatus: order.paymentStatus,
            amount: order.amount,
            createdAt: toIso(order.createdAt),
            updatedAt: toIso(order.updatedAt),
            buyer: {
                name: buyer?.name ?? "Buyer",
                phone: includeShippingAddress ? buyer?.phone ?? null : undefined,
            },
            listing: listing
                ? {
                    id: idString(listing._id),
                    title: listing.title,
                    image: listing.images[0] ?? null,
                    price: listing.price,
                }
                : null,
        };
        if (includeShippingAddress) {
            response.shippingAddress = order.shippingAddress ?? null;
        }
        return response;
    });
}
export async function getOverview(seller) {
    const db = getDatabase();
    const listingRows = await db
        .collection("listings")
        .aggregate([
        { $match: listingFilter(seller) },
        {
            $group: {
                _id: null,
                totalListings: { $sum: 1 },
                activeListings: { $sum: { $cond: [{ $eq: ["$status", "active"] }, 1, 0] } },
                pendingListings: { $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] } },
                rejectedListings: { $sum: { $cond: [{ $eq: ["$status", "rejected"] }, 1, 0] } },
                soldListings: { $sum: { $cond: [{ $eq: ["$status", "sold"] }, 1, 0] } },
            },
        },
    ])
        .toArray();
    const orderFilter = sellerOrderFilter(seller);
    const paidFilter = paidOrderFilter(seller);
    const currentMonthStart = startOfUtcMonth(new Date());
    const [totalOrders, pendingOrders, completedOrders, totalRevenueRows, monthlyRevenueRows] = await Promise.all([
        db.collection("orders").countDocuments(orderFilter),
        db.collection("orders").countDocuments({
            ...orderFilter,
            status: { $in: ["pending", "confirmed", "processing", "shipped"] },
        }),
        db.collection("orders").countDocuments({
            ...orderFilter,
            status: "delivered",
        }),
        db
            .collection("orders")
            .aggregate([
            { $match: paidFilter },
            { $group: { _id: null, totalRevenue: { $sum: "$amount" } } },
        ])
            .toArray(),
        db
            .collection("orders")
            .aggregate([
            { $match: { ...paidFilter, createdAt: { $gte: currentMonthStart } } },
            { $group: { _id: null, totalRevenue: { $sum: "$amount" } } },
        ])
            .toArray(),
    ]);
    const listingStats = listingRows[0];
    return {
        totalListings: listingStats?.totalListings ?? 0,
        activeListings: listingStats?.activeListings ?? 0,
        pendingListings: listingStats?.pendingListings ?? 0,
        rejectedListings: listingStats?.rejectedListings ?? 0,
        soldListings: listingStats?.soldListings ?? 0,
        totalOrders,
        pendingOrders,
        completedOrders,
        totalRevenue: totalRevenueRows[0]?.totalRevenue ?? 0,
        monthlyRevenue: monthlyRevenueRows[0]?.totalRevenue ?? 0,
    };
}
export async function getSellerListings(seller, page, status) {
    const db = getDatabase();
    const filter = listingFilter(seller, status);
    const [listings, total] = await Promise.all([
        db
            .collection("listings")
            .find(filter)
            .sort({ createdAt: -1 })
            .skip((page.page - 1) * page.limit)
            .limit(page.limit)
            .toArray(),
        db.collection("listings").countDocuments(filter),
    ]);
    return { items: listings.map(listingDto), meta: metaFromList(page, total) };
}
export async function createListing(seller, input) {
    const db = getDatabase();
    const categoryId = await requireActiveCategory(input.categoryId);
    const now = new Date();
    const listing = {
        _id: new ObjectId(),
        sellerId: /^[\da-f]{24}$/i.test(seller.id) ? new ObjectId(seller.id) : seller.id,
        title: input.title,
        description: input.description,
        images: input.images,
        price: input.price,
        categoryId,
        condition: input.condition,
        location: input.location,
        status: "pending",
        isFeatured: false,
        views: 0,
        createdAt: now,
        updatedAt: now,
    };
    await db.collection("listings").insertOne(listing);
    return listingDto(listing);
}
export async function getSellerListing(seller, listingId) {
    return listingDto(await requireOwnedListing(seller, listingId));
}
export async function updateListing(seller, listingId, input) {
    const db = getDatabase();
    const listing = await requireOwnedListing(seller, listingId);
    if (listing.status === "sold") {
        throw new ApiError(409, "Sold listings cannot be edited.");
    }
    const nextCategoryId = input.categoryId
        ? await requireActiveCategory(input.categoryId)
        : listing.categoryId;
    const nextStatus = listing.status === "active" || listing.status === "approved" || listing.status === "rejected"
        ? "pending"
        : listing.status;
    const updatedAt = new Date();
    const result = await db.collection("listings").updateOne({
        _id: listing._id,
        sellerId: { $in: idCandidates(seller.id) },
        status: listing.status,
        isDeleted: { $ne: true },
    }, {
        $set: {
            title: input.title ?? listing.title,
            description: input.description ?? listing.description,
            images: input.images ?? listing.images,
            price: input.price ?? listing.price,
            categoryId: nextCategoryId,
            condition: input.condition ?? listing.condition,
            location: input.location ?? listing.location,
            status: nextStatus,
            updatedAt,
        },
    });
    if (result.matchedCount !== 1) {
        throw new ApiError(409, "Listing changed while it was being updated. Refresh and try again.");
    }
    const updatedListing = await requireOwnedListing(seller, listingId);
    return listingDto(updatedListing);
}
export async function deleteListing(seller, listingId) {
    const db = getDatabase();
    const listing = await requireOwnedListing(seller, listingId);
    const listings = db.collection("listings");
    const tombstone = await listings.updateOne({
        _id: listing._id,
        sellerId: { $in: idCandidates(seller.id) },
        isDeleted: { $ne: true },
    }, { $set: { isDeleted: true, updatedAt: new Date() } });
    if (tombstone.matchedCount !== 1) {
        throw new ApiError(404, "Listing not found.");
    }
    const listingIds = idCandidates(idString(listing._id));
    const hasOrder = await db
        .collection("orders")
        .findOne({ listingId: { $in: listingIds } }, { projection: { _id: 1 } });
    if (hasOrder) {
        return { softDeleted: true };
    }
    const result = await listings.deleteOne({
        _id: listing._id,
        sellerId: { $in: idCandidates(seller.id) },
        isDeleted: true,
    });
    if (result.deletedCount !== 1) {
        throw new ApiError(409, "Listing could not be removed safely. Refresh and try again.");
    }
    return { softDeleted: false };
}
export async function getSellerOrders(seller, page, status) {
    const db = getDatabase();
    const filter = sellerOrderFilter(seller, status);
    const [orders, total] = await Promise.all([
        db
            .collection("orders")
            .find(filter)
            .sort({ createdAt: -1 })
            .skip((page.page - 1) * page.limit)
            .limit(page.limit)
            .toArray(),
        db.collection("orders").countDocuments(filter),
    ]);
    return {
        items: await enrichOrderRows(orders, false),
        meta: metaFromList(page, total),
    };
}
async function requireOwnedOrder(seller, orderId) {
    const order = await getDatabase()
        .collection("orders")
        .findOne({
        _id: orderIdFromParam(orderId),
        sellerId: { $in: idCandidates(seller.id) },
    });
    if (!order) {
        throw new ApiError(404, "Order not found.");
    }
    return order;
}
export async function getSellerOrder(seller, orderId) {
    const order = await requireOwnedOrder(seller, orderId);
    const [enriched] = await enrichOrderRows([order], true);
    return enriched;
}
export async function markOrderProcessing(seller, orderId) {
    const db = getDatabase();
    const order = await requireOwnedOrder(seller, orderId);
    if (order.status !== "confirmed" || order.paymentStatus !== "paid") {
        throw new ApiError(409, "Only confirmed, paid orders can be marked as processing.");
    }
    const result = await db.collection("orders").updateOne({
        _id: order._id,
        sellerId: { $in: idCandidates(seller.id) },
        status: "confirmed",
        paymentStatus: "paid",
    }, { $set: { status: "processing", updatedAt: new Date() } });
    if (result.modifiedCount !== 1) {
        throw new ApiError(409, "Order changed while it was being updated. Refresh and try again.");
    }
    return getSellerOrder(seller, orderId);
}
export async function markOrderShipped(seller, orderId) {
    const db = getDatabase();
    const order = await requireOwnedOrder(seller, orderId);
    if ((order.status !== "confirmed" && order.status !== "processing") ||
        order.paymentStatus !== "paid") {
        throw new ApiError(409, "Only confirmed or processing, paid orders can be marked shipped.");
    }
    const result = await db.collection("orders").updateOne({
        _id: order._id,
        sellerId: { $in: idCandidates(seller.id) },
        $or: [
            { status: "confirmed", paymentStatus: "paid" },
            { status: "processing", paymentStatus: "paid" },
        ],
    }, { $set: { status: "shipped", updatedAt: new Date() } });
    if (result.modifiedCount !== 1) {
        throw new ApiError(409, "Order changed while it was being updated. Refresh and try again.");
    }
    return getSellerOrder(seller, orderId);
}
export async function getSellerProfile(seller) {
    const user = await getDatabase()
        .collection("users")
        .findOne({ _id: { $in: idCandidates(seller.id) } });
    if (!user) {
        throw new ApiError(404, "Seller profile not found.");
    }
    return profileDto(user);
}
export async function updateSellerProfile(seller, input) {
    const users = getDatabase().collection("users");
    const result = await users.updateOne({ _id: { $in: idCandidates(seller.id) }, role: "seller", sellerStatus: "approved" }, { $set: { ...input, updatedAt: new Date() } });
    if (result.matchedCount !== 1) {
        throw new ApiError(404, "Seller profile not found.");
    }
    return getSellerProfile(seller);
}
export async function getSalesAnalytics(seller) {
    const db = getDatabase();
    const paidFilter = paidOrderFilter(seller);
    const startDate = startOfRollingYear(new Date());
    const [monthlyRows, statusRows, bestListingRows, recentOrders] = await Promise.all([
        db
            .collection("orders")
            .aggregate([
            { $match: { ...paidFilter, createdAt: { $gte: startDate } } },
            {
                $group: {
                    _id: {
                        $dateToString: {
                            format: "%Y-%m",
                            date: "$createdAt",
                            timezone: "UTC",
                        },
                    },
                    paidOrders: { $sum: 1 },
                    revenue: { $sum: "$amount" },
                },
            },
            { $sort: { _id: 1 } },
        ])
            .toArray(),
        db
            .collection("orders")
            .aggregate([
            { $match: sellerOrderFilter(seller) },
            { $group: { _id: "$status", count: { $sum: 1 } } },
            { $sort: { _id: 1 } },
        ])
            .toArray(),
        db
            .collection("orders")
            .aggregate([
            { $match: paidFilter },
            {
                $group: {
                    _id: "$listingId",
                    unitsSold: { $sum: 1 },
                    revenue: { $sum: "$amount" },
                },
            },
            { $sort: { unitsSold: -1, revenue: -1 } },
            { $limit: 5 },
        ])
            .toArray(),
        db
            .collection("orders")
            .find(paidFilter)
            .sort({ createdAt: -1 })
            .limit(10)
            .toArray(),
    ]);
    const listingIds = objectIdValues(bestListingRows.map((row) => row._id));
    const bestListings = listingIds.length > 0
        ? await db
            .collection("listings")
            .find({ _id: { $in: listingIds } })
            .project({ title: 1, images: 1, price: 1 })
            .toArray()
        : [];
    const listingById = new Map(bestListings.map((listing) => [idString(listing._id), listing]));
    const bestSellingListings = bestListingRows.map((row) => {
        const listing = listingById.get(idString(row._id));
        return {
            listingId: idString(row._id),
            title: listing?.title ?? "Listing no longer available",
            image: listing?.images[0] ?? null,
            unitsSold: row.unitsSold,
            revenue: row.revenue,
        };
    });
    const recentSales = await enrichOrderRows(recentOrders, false);
    return {
        monthlySales: monthlyRows.map((row) => ({ month: row._id, paidOrders: row.paidOrders })),
        monthlyRevenue: monthlyRows.map((row) => ({ month: row._id, revenue: row.revenue })),
        orderStatusDistribution: statusRows.map((row) => ({ status: row._id, orders: row.count })),
        bestSellingListings,
        recentSales,
    };
}
