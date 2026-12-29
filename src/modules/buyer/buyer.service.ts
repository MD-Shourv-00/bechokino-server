import { MongoServerError, ObjectId, type Filter } from "mongodb";
import { getDatabase } from "../../config/db.js";
import {
  getClientBaseUrl,
  getStripeClient,
  getStripeCurrency,
  toStripeMinorUnits,
} from "../../config/stripe.js";
import type { AuthenticatedPrincipal } from "../../types/auth.js";
import { ApiError } from "../../utils/api-error.js";
import type { PageOptions, SellerListingDocument, SellerOrderDocument, SellerUserDocument } from "../seller/seller.interface.js";
import type {
  BuyerListResult,
  BuyerOrderList,
  BuyerReviewDocument,
  BuyerUserDocument,
  CreateOrderInput,
  CreateReviewInput,
  CreateSellerApplicationInput,
  BuyerProfileUpdateInput,
  SellerApplicationDocument,
} from "./buyer.interface.js";

interface ReviewListingSummary {
  _id: ObjectId;
  title: string;
  images: string[];
  price: number;
}

interface ReviewSellerSummary {
  _id: ObjectId | string;
  name?: string;
  businessName?: string;
  image?: string | null;
}

let reviewIndexPromise: Promise<string> | null = null;
let applicationIndexPromise: Promise<string> | null = null;

function idCandidates(id: string): Array<ObjectId | string> {
  if (/^[\da-f]{24}$/i.test(id)) {
    return [new ObjectId(id), id];
  }
  return [id];
}

function idString(id: ObjectId | string): string {
  return id instanceof ObjectId ? id.toHexString() : id;
}

function uniqueIdCandidates(ids: Array<ObjectId | string>): Array<ObjectId | string> {
  const values = new Map<string, ObjectId | string>();
  for (const id of ids) {
    if (id instanceof ObjectId) {
      values.set(`objectId:${id.toHexString()}`, id);
    } else if (/^[\da-f]{24}$/i.test(id)) {
      values.set(`objectId:${id.toLowerCase()}`, new ObjectId(id));
      values.set(`string:${id}`, id);
    } else {
      values.set(`string:${id}`, id);
    }
  }
  return [...values.values()];
}

function listingObjectIds(ids: Array<ObjectId | string>): ObjectId[] {
  const values = new Map<string, ObjectId>();
  for (const id of ids) {
    if (id instanceof ObjectId) {
      values.set(id.toHexString(), id);
    } else if (/^[\da-f]{24}$/i.test(id)) {
      const objectId = new ObjectId(id);
      values.set(objectId.toHexString(), objectId);
    }
  }
  return [...values.values()];
}

function orderIdFromParam(id: string): ObjectId {
  if (!/^[\da-f]{24}$/i.test(id)) {
    throw new ApiError(400, "Order id must be a valid MongoDB id.");
  }
  return new ObjectId(id);
}

function listingIdFromParam(id: string): ObjectId {
  if (!/^[\da-f]{24}$/i.test(id)) {
    throw new ApiError(400, "Listing id must be a valid MongoDB id.");
  }
  return new ObjectId(id);
}

function toIso(value: Date | undefined): string | null {
  return value instanceof Date && !Number.isNaN(value.getTime()) ? value.toISOString() : null;
}

function buyerOrderFilter(
  buyer: AuthenticatedPrincipal,
  status?: string,
): Filter<SellerOrderDocument> {
  const filter: Filter<SellerOrderDocument> = {
    buyerId: { $in: idCandidates(buyer.id) },
  };
  if (status) {
    filter.status = status as SellerOrderDocument["status"];
  }
  return filter;
}

async function requireBuyerDocument(buyer: AuthenticatedPrincipal): Promise<BuyerUserDocument> {
  const user = await getDatabase()
    .collection<BuyerUserDocument>("users")
    .findOne({ _id: { $in: idCandidates(buyer.id) } });
  if (!user) {
    throw new ApiError(401, "The account for this session was not found.");
  }
  return user;
}

function profileDto(user: BuyerUserDocument): Record<string, unknown> {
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

async function decorateOrders(orders: SellerOrderDocument[]): Promise<Array<Record<string, unknown>>> {
  const db = getDatabase();
  const listingIds = listingObjectIds(orders.map((order) => order.listingId));
  const sellerIds = uniqueIdCandidates(orders.flatMap((order) => idCandidates(idString(order.sellerId))));

  const [listings, sellers] = await Promise.all([
    listingIds.length > 0
      ? db
          .collection<SellerListingDocument>("listings")
          .find({ _id: { $in: listingIds } })
          .toArray()
      : Promise.resolve([]),
    sellerIds.length > 0
      ? db.collection<ReviewSellerSummary>("users").find({ _id: { $in: sellerIds } }).toArray()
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

async function activeWishlistListings(user: BuyerUserDocument): Promise<SellerListingDocument[]> {
  const storedIds = Array.isArray(user.wishlist)
    ? [...new Set(user.wishlist
        .filter((value): value is string => typeof value === "string")
        .map((value) => value.toLowerCase()))]
    : [];
  const ids = listingObjectIds(storedIds);
  if (ids.length === 0) return [];

  const listings = await getDatabase()
    .collection<SellerListingDocument>("listings")
    .find({ _id: { $in: ids }, status: "active", isDeleted: { $ne: true } })
    .toArray();
  const byId = new Map(listings.map((listing) => [idString(listing._id), listing]));
  const ordered = storedIds
    .map((id) => byId.get(id.toLowerCase()))
    .filter((listing): listing is SellerListingDocument => listing !== undefined);
  return ordered;
}

function listingDto(listing: SellerListingDocument): Record<string, unknown> {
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

async function ensureReviewUniqueIndex(): Promise<void> {
  if (!reviewIndexPromise) {
    reviewIndexPromise = getDatabase()
      .collection<BuyerReviewDocument>("reviews")
      .createIndex({ orderId: 1 }, { unique: true });
  }
  await reviewIndexPromise;
}

async function ensureOnePendingApplicationIndex(): Promise<void> {
  if (!applicationIndexPromise) {
    applicationIndexPromise = getDatabase()
      .collection<SellerApplicationDocument>("sellerApplications")
      .createIndex(
        { userId: 1 },
        {
          unique: true,
          name: "seller_applications_one_pending_per_user",
          partialFilterExpression: { status: "pending" },
        },
      );
  }
  await applicationIndexPromise;
}

function isDuplicateKey(error: unknown): boolean {
  return error instanceof MongoServerError && error.code === 11000;
}

export async function getBuyerOverview(
  buyer: AuthenticatedPrincipal,
): Promise<Record<string, unknown>> {
  const db = getDatabase();
  const filter = buyerOrderFilter(buyer);
  const [totalOrders, pendingOrders, completedOrders, user, recentOrderDocs] = await Promise.all([
    db.collection<SellerOrderDocument>("orders").countDocuments(filter),
    db.collection<SellerOrderDocument>("orders").countDocuments({
      ...filter,
      status: { $in: ["pending", "confirmed", "processing", "shipped"] },
    }),
    db.collection<SellerOrderDocument>("orders").countDocuments({ ...filter, status: "delivered" }),
    requireBuyerDocument(buyer),
    db
      .collection<SellerOrderDocument>("orders")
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

export async function getBuyerOrders(
  buyer: AuthenticatedPrincipal,
  page: PageOptions,
  status?: string,
): Promise<BuyerOrderList> {
  const db = getDatabase();
  const filter = buyerOrderFilter(buyer, status);
  const [orders, total] = await Promise.all([
    db
      .collection<SellerOrderDocument>("orders")
      .find(filter)
      .sort({ createdAt: -1 })
      .skip((page.page - 1) * page.limit)
      .limit(page.limit)
      .toArray(),
    db.collection<SellerOrderDocument>("orders").countDocuments(filter),
  ]);

  return {
    items: await decorateOrders(orders),
    meta: { ...page, total, totalPages: Math.ceil(total / page.limit) },
  };
}

async function requireOwnedBuyerOrder(
  buyer: AuthenticatedPrincipal,
  orderId: string,
): Promise<SellerOrderDocument> {
  const order = await getDatabase()
    .collection<SellerOrderDocument>("orders")
    .findOne({ _id: orderIdFromParam(orderId), buyerId: { $in: idCandidates(buyer.id) } });
  if (!order) throw new ApiError(404, "Order not found.");
  return order;
}

export async function getBuyerOrder(
  buyer: AuthenticatedPrincipal,
  orderId: string,
): Promise<Record<string, unknown>> {
  const order = await requireOwnedBuyerOrder(buyer, orderId);
  const [result] = await decorateOrders([order]);
  return result;
}

export async function markBuyerOrderDelivered(
  buyer: AuthenticatedPrincipal,
  orderId: string,
): Promise<Record<string, unknown>> {
  const db = getDatabase();
  const order = await requireOwnedBuyerOrder(buyer, orderId);
  if (order.status !== "shipped" || order.paymentStatus !== "paid") {
    throw new ApiError(409, "Only shipped, paid orders can be marked delivered.");
  }

  const result = await db.collection<SellerOrderDocument>("orders").updateOne(
    {
      _id: order._id,
      buyerId: { $in: idCandidates(buyer.id) },
      status: "shipped",
      paymentStatus: "paid",
    },
    { $set: { status: "delivered", updatedAt: new Date() } },
  );
  if (result.modifiedCount !== 1) {
    throw new ApiError(409, "Order changed while it was being updated. Refresh and try again.");
  }
  return getBuyerOrder(buyer, orderId);
}

export async function getBuyerWishlist(
  buyer: AuthenticatedPrincipal,
): Promise<Array<Record<string, unknown>>> {
  const user = await requireBuyerDocument(buyer);
  return (await activeWishlistListings(user)).map(listingDto);
}

export async function addWishlistItem(
  buyer: AuthenticatedPrincipal,
  listingId: string,
): Promise<Record<string, unknown>> {
  const objectId = listingIdFromParam(listingId);
  const db = getDatabase();
  const listing = await db.collection<SellerListingDocument>("listings").findOne({
    _id: objectId,
    status: "active",
    isDeleted: { $ne: true },
  });
  if (!listing) throw new ApiError(404, "Active listing not found.");

  const user = await requireBuyerDocument(buyer);
  const normalizedId = objectId.toHexString();
  const storedWishlist = Array.isArray(user.wishlist)
    ? user.wishlist.filter((value): value is string => typeof value === "string")
    : [];
  const alreadySaved = storedWishlist.some((value) => value.toLowerCase() === normalizedId);

  if (!alreadySaved) {
    await db.collection<BuyerUserDocument>("users").updateOne(
      { _id: user._id },
      { $addToSet: { wishlist: normalizedId }, $set: { updatedAt: new Date() } },
    );
  }

  return { added: !alreadySaved, item: listingDto(listing) };
}

export async function removeWishlistItem(
  buyer: AuthenticatedPrincipal,
  listingId: string,
): Promise<{ removed: boolean }> {
  const objectId = listingIdFromParam(listingId);
  const user = await requireBuyerDocument(buyer);
  const result = await getDatabase().collection<BuyerUserDocument>("users").updateOne(
    { _id: user._id },
    {
      $pull: {
        wishlist: { $in: [objectId.toHexString(), objectId.toHexString().toUpperCase()] },
      },
      $set: { updatedAt: new Date() },
    },
  );
  return { removed: result.modifiedCount > 0 };
}

export async function getBuyerProfile(
  buyer: AuthenticatedPrincipal,
): Promise<Record<string, unknown>> {
  return profileDto(await requireBuyerDocument(buyer));
}

export async function updateBuyerProfile(
  buyer: AuthenticatedPrincipal,
  update: BuyerProfileUpdateInput,
): Promise<Record<string, unknown>> {
  const user = await requireBuyerDocument(buyer);
  await getDatabase().collection<BuyerUserDocument>("users").updateOne(
    { _id: user._id },
    { $set: { ...update, updatedAt: new Date() } },
  );
  return getBuyerProfile(buyer);
}

export async function getBuyerReviews(
  buyer: AuthenticatedPrincipal,
  page: PageOptions,
): Promise<BuyerListResult<Record<string, unknown>>> {
  const db = getDatabase();
  const reviewerIds = idCandidates(buyer.id);
  const filter: Filter<BuyerReviewDocument> = { reviewerId: { $in: reviewerIds } };
  const [reviews, total] = await Promise.all([
    db
      .collection<BuyerReviewDocument>("reviews")
      .find(filter)
      .sort({ createdAt: -1 })
      .skip((page.page - 1) * page.limit)
      .limit(page.limit)
      .toArray(),
    db.collection<BuyerReviewDocument>("reviews").countDocuments(filter),
  ]);

  const listingIds = listingObjectIds(reviews.map((review) => review.listingId));
  const sellerIds = uniqueIdCandidates(reviews.map((review) => review.sellerId));
  const [listings, sellers] = await Promise.all([
    listingIds.length > 0
      ? db.collection<ReviewListingSummary>("listings").find({ _id: { $in: listingIds } }).toArray()
      : Promise.resolve([]),
    sellerIds.length > 0
      ? db.collection<ReviewSellerSummary>("users").find({ _id: { $in: sellerIds } }).toArray()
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

export async function createBuyerReview(
  buyer: AuthenticatedPrincipal,
  input: CreateReviewInput,
): Promise<Record<string, unknown>> {
  const db = getDatabase();
  const order = await requireOwnedBuyerOrder(buyer, input.orderId);
  if (order.status !== "delivered" || order.paymentStatus !== "paid") {
    throw new ApiError(409, "A review can be submitted only for a delivered, paid order.");
  }

  const reviews = db.collection<BuyerReviewDocument>("reviews");
  await ensureReviewUniqueIndex();
  const orderIds = idCandidates(idString(order._id));
  const existingReview = await reviews.findOne({ orderId: { $in: orderIds } });
  if (existingReview) {
    throw new ApiError(409, "A review already exists for this order.");
  }

  const user = await requireBuyerDocument(buyer);
  const review: BuyerReviewDocument = {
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
  } catch (error) {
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

async function latestSellerApplication(
  user: BuyerUserDocument,
): Promise<SellerApplicationDocument | null> {
  return getDatabase()
    .collection<SellerApplicationDocument>("sellerApplications")
    .find({ userId: { $in: idCandidates(idString(user._id)) } })
    .sort({ createdAt: -1 })
    .limit(1)
    .next();
}

function sellerApplicationDto(
  application: SellerApplicationDocument | null,
): Record<string, unknown> | null {
  if (!application) return null;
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

export async function getSellerApplicationStatus(
  buyer: AuthenticatedPrincipal,
): Promise<Record<string, unknown>> {
  const user = await requireBuyerDocument(buyer);
  const application = await latestSellerApplication(user);
  return {
    role: user.role ?? "",
    sellerStatus: user.sellerStatus ?? null,
    application: sellerApplicationDto(application),
  };
}

export async function createSellerApplication(
  buyer: AuthenticatedPrincipal,
  input: CreateSellerApplicationInput,
): Promise<Record<string, unknown>> {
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

  const created: SellerApplicationDocument = {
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
    await db.collection<SellerApplicationDocument>("sellerApplications").insertOne(created);
  } catch (error) {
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
export async function createOrder(
  buyer: AuthenticatedPrincipal,
  input: CreateOrderInput,
): Promise<Record<string, unknown>> {
  const db = getDatabase();
  const orders = db.collection<SellerOrderDocument>("orders");
  const listingObjectId = listingIdFromParam(input.listingId);

  const listing = await db.collection<SellerListingDocument>("listings").findOne({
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
  const listingIds: Array<ObjectId | string> = [listing._id, idString(listing._id)];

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

  let order: SellerOrderDocument;
  let createdOrder = false;
  if (pendingOrder) {
    order = {
      ...pendingOrder,
      amount: listing.price,
      shippingAddress: input.shippingAddress,
      updatedAt: now,
    };
    await orders.updateOne(
      { _id: pendingOrder._id },
      {
        $set: {
          amount: listing.price,
          shippingAddress: input.shippingAddress,
          updatedAt: now,
        },
      },
    );
  } else {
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
  let checkoutUrl: string;
  let stripeSessionId: string;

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
  } catch (error) {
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
  await orders.updateOne(
    { _id: order._id, status: "pending", paymentStatus: "unpaid" },
    { $set: { stripeSessionId, updatedAt } },
  );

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
