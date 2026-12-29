import { MongoServerError, ObjectId } from "mongodb";
import { getDatabase } from "../../config/db.js";
import { getClientBaseUrl, getStripeClient, getStripeCurrency, toStripeMinorUnits, } from "../../config/stripe.js";
import { ApiError } from "../../utils/api-error.js";
let reviewIndexPromise = null;
let applicationIndexPromise = null;
function idCandidates(id) {
    if (/^[\da-f]{24}$/i.test(id)) {
        return [new ObjectId(id), id];
    }
    return [id];
}
function idString(id) {
    return id instanceof ObjectId ? id.toHexString() : id;
}
function uniqueIdCandidates(ids) {
    const values = new Map();
    for (const id of ids) {
        if (id instanceof ObjectId) {
            values.set(`objectId:${id.toHexString()}`, id);
        }
        else if (/^[\da-f]{24}$/i.test(id)) {
            values.set(`objectId:${id.toLowerCase()}`, new ObjectId(id));
            values.set(`string:${id}`, id);
        }
        else {
            values.set(`string:${id}`, id);
        }
    }
    return [...values.values()];
}
function listingObjectIds(ids) {
    const values = new Map();
    for (const id of ids) {
        if (id instanceof ObjectId) {
            values.set(id.toHexString(), id);
        }
        else if (/^[\da-f]{24}$/i.test(id)) {
            const objectId = new ObjectId(id);
            values.set(objectId.toHexString(), objectId);
        }
    }
    return [...values.values()];
}
function orderIdFromParam(id) {
    if (!/^[\da-f]{24}$/i.test(id)) {
        throw new ApiError(400, "Order id must be a valid MongoDB id.");
    }
    return new ObjectId(id);
}
function listingIdFromParam(id) {
    if (!/^[\da-f]{24}$/i.test(id)) {
        throw new ApiError(400, "Listing id must be a valid MongoDB id.");
    }
    return new ObjectId(id);
}
function toIso(value) {
    return value instanceof Date && !Number.isNaN(value.getTime()) ? value.toISOString() : null;
}
function buyerOrderFilter(buyer, status) {
    const filter = {
        buyerId: { $in: idCandidates(buyer.id) },
    };
    if (status) {
        filter.status = status;
    }
    return filter;
}
async function requireBuyerDocument(buyer) {
    const user = await getDatabase()
        .collection("users")
        .findOne({ _id: { $in: idCandidates(buyer.id) } });
    if (!user) {
        throw new ApiError(401, "The account for this session was not found.");
    }
    return user;
}
function profileDto(user) {
    return {
        id: idString(user._id),
        name: user.name ?? "",
        email: user.email ?? "",
        image: user.image ?? null,
        phone: user.phone ?? "",
        address: user.address ?? "",
        role: user.role ?? "",
        sellerStatus: user.sellerStatus ?? null,
    };
}
async function decorateOrders(orders) {
    const db = getDatabase();
    const listingIds = listingObjectIds(orders.map((order) => order.listingId));
    const sellerIds = uniqueIdCandidates(orders.flatMap((order) => idCandidates(idString(order.sellerId))));
    const [listings, sellers] = await Promise.all([
        listingIds.length > 0
            ? db
                .collection("listings")
                .find({ _id: { $in: listingIds } })
                .toArray()
            : Promise.resolve([]),
        sellerIds.length > 0
            ? db.collection("users").find({ _id: { $in: sellerIds } }).toArray()
            : Promise.resolve([]),
    ]);
    const listingsById = new Map(listings.map((listing) => [idString(listing._id), listing]));
    const sellersById = new Map(sellers.map((seller) => [idString(seller._id), seller]));
    return orders.map((order) => {
        const listing = listingsById.get(idString(order.listingId));
        const seller = sellersById.get(idString(order.sellerId));
        return {
            id: idString(order._id),
            status: order.status,
            paymentStatus: order.paymentStatus,
            amount: order.amount,
            shippingAddress: order.shippingAddress ?? null,
            createdAt: toIso(order.createdAt),
            updatedAt: toIso(order.updatedAt),
            listing: listing
                ? {
                    id: idString(listing._id),
                    title: listing.title,
                    image: listing.images[0] ?? null,
                    price: listing.price,
                    condition: listing.condition,
                    location: listing.location,
                }
                : null,
            seller: seller
                ? {
                    id: idString(seller._id),
                    name: seller.name ?? "Seller",
                    businessName: seller.businessName ?? "",
                    image: seller.image ?? null,
                }
                : null,
        };
    });
}
async function activeWishlistListings(user) {
    const storedIds = Array.isArray(user.wishlist)
        ? [...new Set(user.wishlist
                .filter((value) => typeof value === "string")
                .map((value) => value.toLowerCase()))]
        : [];
    const ids = listingObjectIds(storedIds);
    if (ids.length === 0)
        return [];
    const listings = await getDatabase()
        .collection("listings")
        .find({ _id: { $in: ids }, status: "active", isDeleted: { $ne: true } })
        .toArray();
    const byId = new Map(listings.map((listing) => [idString(listing._id), listing]));
    const ordered = storedIds
        .map((id) => byId.get(id.toLowerCase()))
        .filter((listing) => listing !== undefined);
    return ordered;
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
        createdAt: toIso(listing.createdAt),
    };
}
async function ensureReviewUniqueIndex() {
    if (!reviewIndexPromise) {
        reviewIndexPromise = getDatabase()
            .collection("reviews")
            .createIndex({ orderId: 1 }, { unique: true });
    }
    await reviewIndexPromise;
}
async function ensureOnePendingApplicationIndex() {
    if (!applicationIndexPromise) {
        applicationIndexPromise = getDatabase()
            .collection("sellerApplications")
            .createIndex({ userId: 1 }, {
            unique: true,
            name: "seller_applications_one_pending_per_user",
            partialFilterExpression: { status: "pending" },
        });
    }
    await applicationIndexPromise;
}
function isDuplicateKey(error) {
    return error instanceof MongoServerError && error.code === 11000;
}
export async function getBuyerOverview(buyer) {
    const db = getDatabase();
    const filter = buyerOrderFilter(buyer);
    const [totalOrders, pendingOrders, completedOrders, user, recentOrderDocs] = await Promise.all([
        db.collection("orders").countDocuments(filter),
        db.collection("orders").countDocuments({
            ...filter,
            status: { $in: ["pending", "confirmed", "processing", "shipped"] },
        }),
        db.collection("orders").countDocuments({ ...filter, status: "delivered" }),
        requireBuyerDocument(buyer),
        db
            .collection("orders")
            .find(filter)
            .sort({ createdAt: -1 })
            .limit(5)
            .toArray(),
    ]);
    const [recentOrders, wishlistItems] = await Promise.all([
        decorateOrders(recentOrderDocs),
        activeWishlistListings(user),
    ]);
    return {
        totalOrders,
        pendingOrders,
        completedOrders,
        wishlistCount: wishlistItems.length,
        recentOrders,
    };
}
export async function getBuyerOrders(buyer, page, status) {
    const db = getDatabase();
    const filter = buyerOrderFilter(buyer, status);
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
        items: await decorateOrders(orders),
        meta: { ...page, total, totalPages: Math.ceil(total / page.limit) },
    };
}
async function requireOwnedBuyerOrder(buyer, orderId) {
    const order = await getDatabase()
        .collection("orders")
        .findOne({ _id: orderIdFromParam(orderId), buyerId: { $in: idCandidates(buyer.id) } });
    if (!order)
        throw new ApiError(404, "Order not found.");
    return order;
}
export async function getBuyerOrder(buyer, orderId) {
    const order = await requireOwnedBuyerOrder(buyer, orderId);
    const [result] = await decorateOrders([order]);
    return result;
}
export async function markBuyerOrderDelivered(buyer, orderId) {
    const db = getDatabase();
    const order = await requireOwnedBuyerOrder(buyer, orderId);
    if (order.status !== "shipped" || order.paymentStatus !== "paid") {
        throw new ApiError(409, "Only shipped, paid orders can be marked delivered.");
    }
    const result = await db.collection("orders").updateOne({
        _id: order._id,
        buyerId: { $in: idCandidates(buyer.id) },
        status: "shipped",
        paymentStatus: "paid",
    }, { $set: { status: "delivered", updatedAt: new Date() } });
    if (result.modifiedCount !== 1) {
        throw new ApiError(409, "Order changed while it was being updated. Refresh and try again.");
    }
    return getBuyerOrder(buyer, orderId);
}
export async function getBuyerWishlist(buyer) {
    const user = await requireBuyerDocument(buyer);
    return (await activeWishlistListings(user)).map(listingDto);
}
export async function addWishlistItem(buyer, listingId) {
    const objectId = listingIdFromParam(listingId);
    const db = getDatabase();
    const listing = await db.collection("listings").findOne({
        _id: objectId,
        status: "active",
        isDeleted: { $ne: true },
    });
    if (!listing)
        throw new ApiError(404, "Active listing not found.");
    const user = await requireBuyerDocument(buyer);
    const normalizedId = objectId.toHexString();
    const storedWishlist = Array.isArray(user.wishlist)
        ? user.wishlist.filter((value) => typeof value === "string")
        : [];
    const alreadySaved = storedWishlist.some((value) => value.toLowerCase() === normalizedId);
    if (!alreadySaved) {
        await db.collection("users").updateOne({ _id: user._id }, { $addToSet: { wishlist: normalizedId }, $set: { updatedAt: new Date() } });
    }
    return { added: !alreadySaved, item: listingDto(listing) };
}
export async function removeWishlistItem(buyer, listingId) {
    const objectId = listingIdFromParam(listingId);
    const user = await requireBuyerDocument(buyer);
    const result = await getDatabase().collection("users").updateOne({ _id: user._id }, {
        $pull: {
            wishlist: { $in: [objectId.toHexString(), objectId.toHexString().toUpperCase()] },
        },
        $set: { updatedAt: new Date() },
    });
    return { removed: result.modifiedCount > 0 };
}
export async function getBuyerProfile(buyer) {
    return profileDto(await requireBuyerDocument(buyer));
}
export async function updateBuyerProfile(buyer, update) {
    const user = await requireBuyerDocument(buyer);
    await getDatabase().collection("users").updateOne({ _id: user._id }, { $set: { ...update, updatedAt: new Date() } });
    return getBuyerProfile(buyer);
}
export async function getBuyerReviews(buyer, page) {
    const db = getDatabase();
    const reviewerIds = idCandidates(buyer.id);
    const filter = { reviewerId: { $in: reviewerIds } };
    const [reviews, total] = await Promise.all([
        db
            .collection("reviews")
            .find(filter)
            .sort({ createdAt: -1 })
            .skip((page.page - 1) * page.limit)
            .limit(page.limit)
            .toArray(),
        db.collection("reviews").countDocuments(filter),
    ]);
    const listingIds = listingObjectIds(reviews.map((review) => review.listingId));
    const sellerIds = uniqueIdCandidates(reviews.map((review) => review.sellerId));
    const [listings, sellers] = await Promise.all([
        listingIds.length > 0
            ? db.collection("listings").find({ _id: { $in: listingIds } }).toArray()
            : Promise.resolve([]),
        sellerIds.length > 0
            ? db.collection("users").find({ _id: { $in: sellerIds } }).toArray()
            : Promise.resolve([]),
    ]);
    const listingById = new Map(listings.map((listing) => [idString(listing._id), listing]));
    const sellerById = new Map(sellers.map((seller) => [idString(seller._id), seller]));
    return {
        items: reviews.map((review) => {
            const listing = listingById.get(idString(review.listingId));
            const seller = sellerById.get(idString(review.sellerId));
            return {
                id: idString(review._id),
                orderId: idString(review.orderId),
                rating: review.rating,
                comment: review.comment,
                createdAt: toIso(review.createdAt),
                listing: listing
                    ? { id: idString(listing._id), title: listing.title, image: listing.images[0] ?? null }
                    : null,
                seller: seller
                    ? { name: seller.name ?? "Seller", businessName: seller.businessName ?? "" }
                    : null,
            };
        }),
        meta: { ...page, total, totalPages: Math.ceil(total / page.limit) },
    };
}
export async function createBuyerReview(buyer, input) {
    const db = getDatabase();
    const order = await requireOwnedBuyerOrder(buyer, input.orderId);
    if (order.status !== "delivered" || order.paymentStatus !== "paid") {
        throw new ApiError(409, "A review can be submitted only for a delivered, paid order.");
    }
    const reviews = db.collection("reviews");
    await ensureReviewUniqueIndex();
    const orderIds = idCandidates(idString(order._id));
    const existingReview = await reviews.findOne({ orderId: { $in: orderIds } });
    if (existingReview) {
        throw new ApiError(409, "A review already exists for this order.");
    }
    const user = await requireBuyerDocument(buyer);
    const review = {
        _id: new ObjectId(),
        orderId: order._id,
        reviewerId: user._id,
        sellerId: order.sellerId,
        listingId: order.listingId,
        rating: input.rating,
        comment: input.comment,
        createdAt: new Date(),
    };
    try {
        await reviews.insertOne(review);
    }
    catch (error) {
        if (isDuplicateKey(error)) {
            throw new ApiError(409, "A review already exists for this order.");
        }
        throw error;
    }
    return {
        id: idString(review._id),
        orderId: idString(review.orderId),
        rating: review.rating,
        comment: review.comment,
        createdAt: toIso(review.createdAt),
    };
}
async function latestSellerApplication(user) {
    return getDatabase()
        .collection("sellerApplications")
        .find({ userId: { $in: idCandidates(idString(user._id)) } })
        .sort({ createdAt: -1 })
        .limit(1)
        .next();
}
function sellerApplicationDto(application) {
    if (!application)
        return null;
    return {
        id: idString(application._id),
        businessName: application.businessName,
        businessDescription: application.businessDescription,
        nidOrDocument: application.nidOrDocument,
        status: application.status,
        reviewedAt: toIso(application.reviewedAt ?? undefined),
        createdAt: toIso(application.createdAt),
    };
}
export async function getSellerApplicationStatus(buyer) {
    const user = await requireBuyerDocument(buyer);
    const application = await latestSellerApplication(user);
    return {
        role: user.role ?? "",
        sellerStatus: user.sellerStatus ?? null,
        application: sellerApplicationDto(application),
    };
}
export async function createSellerApplication(buyer, input) {
    const db = getDatabase();
    const user = await requireBuyerDocument(buyer);
    if (user.role !== "buyer") {
        throw new ApiError(409, "Only a buyer account can apply to become a seller.");
    }
    await ensureOnePendingApplicationIndex();
    const application = await latestSellerApplication(user);
    if (application?.status === "pending" || application?.status === "approved") {
        throw new ApiError(409, "A pending or approved seller application already exists.");
    }
    const created = {
        _id: new ObjectId(),
        userId: user._id,
        businessName: input.businessName,
        businessDescription: input.businessDescription,
        nidOrDocument: input.nidOrDocument,
        status: "pending",
        reviewedBy: null,
        reviewedAt: null,
        createdAt: new Date(),
    };
    try {
        await db.collection("sellerApplications").insertOne(created);
    }
    catch (error) {
        if (isDuplicateKey(error)) {
            throw new ApiError(409, "A pending seller application already exists.");
        }
        throw error;
    }
    return sellerApplicationDto(created) ?? {};
}
/**
 * Create (or reuse) the buyer's pending order for an active listing and start
 * a Stripe Checkout Session. The amount always comes from the listing document,
 * never from the request body. Callers must already be authorized as `buyer`.
 */
export async function createOrder(buyer, input) {
    const db = getDatabase();
    const orders = db.collection("orders");
    const listingObjectId = listingIdFromParam(input.listingId);
    const listing = await db.collection("listings").findOne({
        _id: listingObjectId,
        status: "active",
        isDeleted: { $ne: true },
    });
    if (!listing) {
        throw new ApiError(404, "This listing is no longer available.");
    }
    if (idString(listing.sellerId) === buyer.id) {
        throw new ApiError(403, "You cannot order your own listing.");
    }
    const buyerDoc = await requireBuyerDocument(buyer);
    const buyerIds = idCandidates(buyer.id);
    const listingIds = [listing._id, idString(listing._id)];
    const blockingOrder = await orders.findOne({
        buyerId: { $in: buyerIds },
        listingId: { $in: listingIds },
        $or: [
            { paymentStatus: "paid" },
            { status: { $in: ["confirmed", "processing", "shipped", "delivered"] } },
        ],
    });
    if (blockingOrder) {
        throw new ApiError(409, "You already have an active or completed order for this listing.");
    }
    const now = new Date();
    const pendingOrder = await orders.findOne({
        buyerId: { $in: buyerIds },
        listingId: { $in: listingIds },
        status: "pending",
        paymentStatus: "unpaid",
    });
    let order;
    let createdOrder = false;
    if (pendingOrder) {
        order = {
            ...pendingOrder,
            amount: listing.price,
            shippingAddress: input.shippingAddress,
            updatedAt: now,
        };
        await orders.updateOne({ _id: pendingOrder._id }, {
            $set: {
                amount: listing.price,
                shippingAddress: input.shippingAddress,
                updatedAt: now,
            },
        });
    }
    else {
        order = {
            _id: new ObjectId(),
            buyerId: buyerDoc._id,
            sellerId: listing.sellerId,
            listingId: listing._id,
            amount: listing.price,
            status: "pending",
            paymentStatus: "unpaid",
            shippingAddress: input.shippingAddress,
            createdAt: now,
            updatedAt: now,
        };
        await orders.insertOne(order);
        createdOrder = true;
    }
    const orderId = idString(order._id);
    let checkoutUrl;
    let stripeSessionId;
    try {
        const stripe = getStripeClient();
        const clientBaseUrl = getClientBaseUrl();
        const currency = getStripeCurrency();
        const buyerEmail = typeof buyerDoc.email === "string" ? buyerDoc.email.trim() : "";
        const session = await stripe.checkout.sessions.create({
            mode: "payment",
            line_items: [
                {
                    quantity: 1,
                    price_data: {
                        currency,
                        unit_amount: toStripeMinorUnits(order.amount, currency),
                        product_data: { name: listing.title.slice(0, 120) },
                    },
                },
            ],
            success_url: `${clientBaseUrl}/dashboard/user/orders/${orderId}?payment=success&session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: `${clientBaseUrl}/listings/${idString(listing._id)}?payment=cancelled`,
            client_reference_id: orderId,
            metadata: {
                orderId,
                listingId: idString(listing._id),
                buyerId: buyer.id,
                sellerId: idString(listing.sellerId),
            },
            ...(buyerEmail ? { customer_email: buyerEmail } : {}),
        });
        if (!session.url) {
            throw new ApiError(502, "The payment provider did not return a checkout URL.");
        }
        checkoutUrl = session.url;
        stripeSessionId = session.id;
    }
    catch (error) {
        if (createdOrder) {
            await orders
                .deleteOne({ _id: order._id, status: "pending", paymentStatus: "unpaid" })
                .catch(() => undefined);
        }
        if (error instanceof ApiError) {
            throw error;
        }
        console.error("Stripe Checkout Session creation failed.");
        throw new ApiError(502, "Could not start the payment checkout. Please try again.");
    }
    const updatedAt = new Date();
    await orders.updateOne({ _id: order._id, status: "pending", paymentStatus: "unpaid" }, { $set: { stripeSessionId, updatedAt } });
    return {
        order: {
            id: orderId,
            listingId: idString(listing._id),
            sellerId: idString(listing.sellerId),
            amount: order.amount,
            status: "pending",
            paymentStatus: "unpaid",
            shippingAddress: input.shippingAddress,
            createdAt: toIso(order.createdAt),
            updatedAt: updatedAt.toISOString(),
        },
        checkoutUrl,
    };
}
