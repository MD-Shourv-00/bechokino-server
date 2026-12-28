import { MongoServerError, ObjectId, type Filter, type UpdateFilter } from "mongodb";
import { getDatabase } from "../../config/db.js";
import type { AuthenticatedPrincipal } from "../../types/auth.js";
import { ApiError } from "../../utils/api-error.js";
import type { BuyerReviewDocument } from "../buyer/buyer.interface.js";
import type {
  PageMeta,
  SellerListingDocument,
} from "../seller/seller.interface.js";
import type {
  AdminApplicationListQuery,
  AdminCategoryListQuery,
  AdminListingDocument,
  AdminListingListQuery,
  AdminOrderDocument,
  AdminOrderListQuery,
  AdminReviewListQuery,
  AdminSellerApplicationDocument,
  AdminSellerListQuery,
  AdminTransactionListQuery,
  AdminUserDocument,
  AdminUserListQuery,
  ApplicationReviewInput,
  BanUserInput,
  CategoryDocument,
  CategoryInput,
  CategoryUpdateInput,
  ListingFeatureInput,
  ListingRejectInput,
  PaymentDocument,
  PromoteUserInput,
  SellerStatusUpdateInput,
} from "./admin.interface.js";
import {
  applicationDto,
  categoryDto,
  enrichApplications,
  enrichOrders,
  escapeRegex,
  idCandidates,
  idString,
  idValues,
  isUserBanned,
  listingWithRelations,
  loadListingRelations,
  objectIdFromParam,
  objectIdValues,
  pageMeta,
  toIso,
  userDto,
} from "./admin.shared.js";

const BUYER_ROLES = new Set(["user", "buyer", "customer"]);

function isDuplicateKey(error: unknown): boolean {
  return error instanceof MongoServerError && error.code === 11000;
}

function reviewerIdValue(admin: AuthenticatedPrincipal): ObjectId | string {
  return /^[\da-f]{24}$/i.test(admin.id) ? new ObjectId(admin.id) : admin.id;
}

function slugifyName(name: string): string {
  const base = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return base.length >= 2 ? base : `category-${new ObjectId().toHexString().slice(0, 8)}`;
}

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

export async function listUsers(
  query: AdminUserListQuery,
): Promise<{ items: Array<Record<string, unknown>>; meta: PageMeta }> {
  const conditions: Filter<AdminUserDocument>[] = [];
  if (query.role) {
    conditions.push({ role: query.role });
  }
  if (query.status === "banned") {
    conditions.push({
      $or: [{ isBanned: true }, { isBan: true }],
    });
  } else if (query.status === "active") {
    conditions.push({
      isBanned: { $ne: true },
      isBan: { $ne: true },
    });
  }
  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search), "i");
    conditions.push({
      $or: [{ name: pattern }, { email: pattern }, { businessName: pattern }],
    });
  }
  const filter: Filter<AdminUserDocument> = conditions.length > 0 ? { $and: conditions } : {};

  const users = getDatabase().collection<AdminUserDocument>("users");
  const [rows, total] = await Promise.all([
    users
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .toArray(),
    users.countDocuments(filter),
  ]);

  return { items: rows.map(userDto), meta: pageMeta(query, total) };
}

export async function getUserDetail(userId: string): Promise<Record<string, unknown>> {
  const db = getDatabase();
  const candidates = idCandidates(userId);
  const user = await db
    .collection<AdminUserDocument>("users")
    .findOne({ _id: { $in: candidates } });
  if (!user) {
    throw new ApiError(404, "User not found.");
  }

  const orders = db.collection<AdminOrderDocument>("orders");
  const [ordersAsBuyer, ordersAsSeller, listingsCount, reviewsCount, applicationsCount, recentOrders] =
    await Promise.all([
      orders.countDocuments({ buyerId: { $in: candidates } }),
      orders.countDocuments({ sellerId: { $in: candidates } }),
      db
        .collection<SellerListingDocument>("listings")
        .countDocuments({ sellerId: { $in: candidates }, isDeleted: { $ne: true } }),
      db.collection<BuyerReviewDocument>("reviews").countDocuments({ reviewerId: { $in: candidates } }),
      db
        .collection<AdminSellerApplicationDocument>("sellerApplications")
        .countDocuments({ userId: { $in: candidates } }),
      orders
        .find({ buyerId: { $in: candidates } })
        .sort({ createdAt: -1 })
        .limit(5)
        .toArray(),
    ]);

  return {
    ...userDto(user),
    stats: {
      ordersAsBuyer,
      ordersAsSeller,
      listingsCount,
      reviewsCount,
      applicationsCount,
    },
    recentOrders: await enrichOrders(recentOrders, false),
  };
}

export async function setUserBan(
  admin: AuthenticatedPrincipal,
  userId: string,
  input: BanUserInput,
): Promise<Record<string, unknown>> {
  const users = getDatabase().collection<AdminUserDocument>("users");
  const target = await users.findOne({ _id: { $in: idCandidates(userId) } });
  if (!target) {
    throw new ApiError(404, "User not found.");
  }
  if (idString(target._id) === admin.id) {
    throw new ApiError(400, "You cannot change the ban state of your own account.");
  }
  if (target.role === "admin") {
    throw new ApiError(403, "Administrator accounts cannot be banned or unbanned.");
  }

  await users.updateOne(
    { _id: target._id },
    {
      $set: {
        isBanned: input.isBanned,
        isBan: input.isBanned,
        updatedAt: new Date(),
      },
    },
  );

  const updated = await users.findOne({ _id: target._id });
  if (!updated) {
    throw new ApiError(404, "User not found.");
  }
  return userDto(updated);
}

export async function promoteUser(
  admin: AuthenticatedPrincipal,
  userId: string,
  input: PromoteUserInput,
): Promise<Record<string, unknown>> {
  const users = getDatabase().collection<AdminUserDocument>("users");
  const target = await users.findOne({ _id: { $in: idCandidates(userId) } });
  if (!target) {
    throw new ApiError(404, "User not found.");
  }
  if (idString(target._id) === admin.id) {
    throw new ApiError(400, "You cannot change your own role.");
  }
  if (target.role === "admin") {
    throw new ApiError(409, "This account is already an administrator.");
  }
  if (isUserBanned(target)) {
    throw new ApiError(409, "Banned accounts cannot be promoted.");
  }

  const currentRole = target.role ?? "";
  const now = new Date();

  if (input.role === "admin") {
    await users.updateOne(
      { _id: target._id, role: { $ne: "admin" } },
      { $set: { role: "admin", sellerStatus: null, updatedAt: now } },
    );
  } else {
    if (currentRole === "seller" && target.sellerStatus === "approved") {
      throw new ApiError(409, "This account is already an approved seller.");
    }
    if (currentRole !== "seller" && !BUYER_ROLES.has(currentRole)) {
      throw new ApiError(409, "Only buyer accounts can be promoted to seller.");
    }
    await users.updateOne(
      { _id: target._id, role: { $ne: "admin" } },
      { $set: { role: "seller", sellerStatus: "approved", updatedAt: now } },
    );
  }

  const updated = await users.findOne({ _id: target._id });
  if (!updated) {
    throw new ApiError(404, "User not found.");
  }
  return userDto(updated);
}

// ---------------------------------------------------------------------------
// Seller applications and sellers
// ---------------------------------------------------------------------------

export async function listSellerApplications(
  query: AdminApplicationListQuery,
): Promise<{ items: Array<Record<string, unknown>>; meta: PageMeta }> {
  const filter: Filter<AdminSellerApplicationDocument> = query.status
    ? { status: query.status }
    : {};
  const applications = getDatabase().collection<AdminSellerApplicationDocument>("sellerApplications");
  const [rows, total] = await Promise.all([
    applications
      .find(filter)
      .sort({ createdAt: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .toArray(),
    applications.countDocuments(filter),
  ]);

  return { items: await enrichApplications(rows), meta: pageMeta(query, total) };
}

export async function getSellerApplication(applicationId: string): Promise<Record<string, unknown>> {
  const application = await getDatabase()
    .collection<AdminSellerApplicationDocument>("sellerApplications")
    .findOne({ _id: objectIdFromParam(applicationId, "applicationId") });
  if (!application) {
    throw new ApiError(404, "Seller application not found.");
  }
  const [enriched] = await enrichApplications([application]);
  return enriched;
}

export async function reviewSellerApplication(
  admin: AuthenticatedPrincipal,
  applicationId: string,
  input: ApplicationReviewInput,
): Promise<Record<string, unknown>> {
  const db = getDatabase();
  const applications = db.collection<AdminSellerApplicationDocument>("sellerApplications");
  const users = db.collection<AdminUserDocument>("users");

  const application = await applications.findOne({
    _id: objectIdFromParam(applicationId, "applicationId"),
  });
  if (!application) {
    throw new ApiError(404, "Seller application not found.");
  }
  if (application.status !== "pending") {
    throw new ApiError(409, "This seller application has already been reviewed.");
  }

  const user = await users.findOne({ _id: { $in: idCandidates(idString(application.userId)) } });
  if (!user) {
    throw new ApiError(409, "The applicant account no longer exists.");
  }

  const now = new Date();
  const reviewedBy = reviewerIdValue(admin);

  if (input.action === "approve") {
    if (user.role === "admin") {
      throw new ApiError(409, "Administrator accounts cannot be approved as sellers.");
    }
    const applicationResult = await applications.updateOne(
      { _id: application._id, status: "pending" },
      {
        $set: { status: "approved", reviewedBy, reviewedAt: now },
        $unset: { rejectReason: "" },
      },
    );
    if (applicationResult.modifiedCount !== 1) {
      throw new ApiError(409, "This seller application has already been reviewed.");
    }

    const userResult = await users.updateOne(
      { _id: user._id, role: { $ne: "admin" } },
      {
        $set: {
          role: "seller",
          sellerStatus: "approved",
          businessName: application.businessName,
          businessDescription: application.businessDescription,
          updatedAt: now,
        },
      },
    );
    if (userResult.matchedCount !== 1) {
      throw new ApiError(409, "The applicant account could not be updated.");
    }
  } else {
    const update: UpdateFilter<AdminSellerApplicationDocument> = {
      $set: {
        status: "rejected",
        reviewedBy,
        reviewedAt: now,
        ...(input.rejectReason ? { rejectReason: input.rejectReason } : {}),
      },
    };
    if (!input.rejectReason) {
      update.$unset = { rejectReason: "" };
    }
    const applicationResult = await applications.updateOne(
      { _id: application._id, status: "pending" },
      update,
    );
    if (applicationResult.modifiedCount !== 1) {
      throw new ApiError(409, "This seller application has already been reviewed.");
    }

    await users.updateOne(
      { _id: user._id, role: { $ne: "admin" } },
      { $set: { sellerStatus: "rejected", updatedAt: now } },
    );
  }

  return getSellerApplication(applicationId);
}

export async function listSellers(
  query: AdminSellerListQuery,
): Promise<{ items: Array<Record<string, unknown>>; meta: PageMeta }> {
  const conditions: Filter<AdminUserDocument>[] = [{ role: "seller" }];
  if (query.sellerStatus) {
    conditions.push({ sellerStatus: query.sellerStatus });
  }
  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search), "i");
    conditions.push({
      $or: [{ name: pattern }, { email: pattern }, { businessName: pattern }],
    });
  }
  const filter: Filter<AdminUserDocument> = { $and: conditions };

  const users = getDatabase().collection<AdminUserDocument>("users");
  const [rows, total] = await Promise.all([
    users
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .toArray(),
    users.countDocuments(filter),
  ]);

  return { items: rows.map(userDto), meta: pageMeta(query, total) };
}

export async function updateSellerStatus(
  _admin: AuthenticatedPrincipal,
  sellerId: string,
  input: SellerStatusUpdateInput,
): Promise<Record<string, unknown>> {
  const users = getDatabase().collection<AdminUserDocument>("users");
  const seller = await users.findOne({ _id: { $in: idCandidates(sellerId) }, role: "seller" });
  if (!seller) {
    throw new ApiError(404, "Seller not found.");
  }

  if (input.action === "suspend") {
    if (seller.sellerStatus !== "approved") {
      throw new ApiError(409, "Only approved sellers can be suspended.");
    }
    await users.updateOne(
      { _id: seller._id, role: "seller" },
      { $set: { isBanned: true, isBan: true, updatedAt: new Date() } },
    );
  } else {
    if (!isUserBanned(seller)) {
      throw new ApiError(409, "This seller is not currently suspended.");
    }
    await users.updateOne(
      { _id: seller._id, role: "seller" },
      { $set: { isBanned: false, isBan: false, updatedAt: new Date() } },
    );
  }

  const updated = await users.findOne({ _id: seller._id });
  if (!updated) {
    throw new ApiError(404, "Seller not found.");
  }
  return userDto(updated);
}

// ---------------------------------------------------------------------------
// Listings
// ---------------------------------------------------------------------------

async function requireModeratableListing(listingId: string): Promise<AdminListingDocument> {
  const listing = await getDatabase()
    .collection<AdminListingDocument>("listings")
    .findOne({ _id: objectIdFromParam(listingId, "listingId"), isDeleted: { $ne: true } });
  if (!listing) {
    throw new ApiError(404, "Listing not found.");
  }
  return listing;
}

async function listingDetail(listing: AdminListingDocument): Promise<Record<string, unknown>> {
  const relations = await loadListingRelations([listing]);
  return listingWithRelations(
    listing,
    relations.get(idString(listing._id)) ?? { seller: null, category: null },
  );
}

export async function listListings(
  query: AdminListingListQuery,
): Promise<{ items: Array<Record<string, unknown>>; meta: PageMeta }> {
  const conditions: Filter<AdminListingDocument>[] = [{ isDeleted: { $ne: true } }];
  if (query.status) {
    conditions.push({ status: query.status });
  }
  if (query.categoryId) {
    conditions.push({ categoryId: { $in: [new ObjectId(query.categoryId), query.categoryId] } as unknown as ObjectId });
  }
  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search), "i");
    conditions.push({ $or: [{ title: pattern }, { description: pattern }] });
  }
  const filter: Filter<AdminListingDocument> =
    conditions.length === 1 ? conditions[0] : { $and: conditions };

  const sort: Record<string, 1 | -1> = {
    newest: { createdAt: -1 as const },
    oldest: { createdAt: 1 as const },
    price_asc: { price: 1 as const },
    price_desc: { price: -1 as const },
  }[query.sort];

  const listings = getDatabase().collection<AdminListingDocument>("listings");
  const [rows, total] = await Promise.all([
    listings
      .find(filter)
      .sort(sort)
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .toArray(),
    listings.countDocuments(filter),
  ]);

  const relations = await loadListingRelations(rows);
  const items = rows.map((listing) =>
    listingWithRelations(
      listing,
      relations.get(idString(listing._id)) ?? { seller: null, category: null },
    ),
  );
  return { items, meta: pageMeta(query, total) };
}

export async function getListingDetail(listingId: string): Promise<Record<string, unknown>> {
  return listingDetail(await requireModeratableListing(listingId));
}

export async function approveListing(listingId: string): Promise<Record<string, unknown>> {
  const listing = await requireModeratableListing(listingId);
  if (listing.status !== "pending" && listing.status !== "rejected") {
    throw new ApiError(409, "Only pending or rejected listings can be approved.");
  }

  const result = await getDatabase()
    .collection<AdminListingDocument>("listings")
    .updateOne(
      {
        _id: listing._id,
        status: { $in: ["pending", "rejected"] },
        isDeleted: { $ne: true },
      },
      {
        $set: { status: "active", updatedAt: new Date() },
        $unset: { rejectReason: "" },
      },
    );
  if (result.modifiedCount !== 1) {
    throw new ApiError(409, "Listing changed while it was being reviewed. Refresh and try again.");
  }
  return getListingDetail(listingId);
}

export async function rejectListing(
  listingId: string,
  input: ListingRejectInput,
): Promise<Record<string, unknown>> {
  const listing = await requireModeratableListing(listingId);
  if (
    listing.status !== "pending" &&
    listing.status !== "approved" &&
    listing.status !== "active"
  ) {
    throw new ApiError(409, "Only pending or active listings can be rejected.");
  }

  const update: UpdateFilter<AdminListingDocument> = {
    $set: {
      status: "rejected",
      isFeatured: false,
      updatedAt: new Date(),
      ...(input.reason ? { rejectReason: input.reason } : {}),
    },
  };
  if (!input.reason) {
    update.$unset = { rejectReason: "" };
  }

  const result = await getDatabase()
    .collection<AdminListingDocument>("listings")
    .updateOne(
      {
        _id: listing._id,
        status: { $in: ["pending", "approved", "active"] },
        isDeleted: { $ne: true },
      },
      update,
    );
  if (result.modifiedCount !== 1) {
    throw new ApiError(409, "Listing changed while it was being reviewed. Refresh and try again.");
  }
  return getListingDetail(listingId);
}

export async function featureListing(
  listingId: string,
  input: ListingFeatureInput,
): Promise<Record<string, unknown>> {
  const listing = await requireModeratableListing(listingId);
  if (input.isFeatured && listing.status !== "active") {
    throw new ApiError(409, "Only active listings can be featured.");
  }

  await getDatabase()
    .collection<AdminListingDocument>("listings")
    .updateOne(
      { _id: listing._id, isDeleted: { $ne: true } },
      { $set: { isFeatured: input.isFeatured, updatedAt: new Date() } },
    );
  return getListingDetail(listingId);
}

export async function removeListing(
  listingId: string,
): Promise<{ deleted: boolean; softDeleted: boolean }> {
  const db = getDatabase();
  const listing = await requireModeratableListing(listingId);
  const listings = db.collection<AdminListingDocument>("listings");

  // Always soft-delete so moderation history, seller ownership, orders,
  // reviews and wishlist references remain intact. Public/seller queries
  // already exclude `isDeleted: true`.
  const tombstone = await listings.updateOne(
    { _id: listing._id, isDeleted: { $ne: true } },
    { $set: { isDeleted: true, isFeatured: false, updatedAt: new Date() } },
  );
  if (tombstone.matchedCount !== 1) {
    throw new ApiError(404, "Listing not found.");
  }
  return { deleted: true, softDeleted: true };
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

let categorySlugIndexPromise: Promise<string> | null = null;

async function ensureCategorySlugIndex(): Promise<void> {
  if (!categorySlugIndexPromise) {
    categorySlugIndexPromise = getDatabase()
      .collection<CategoryDocument>("categories")
      .createIndex(
        { slug: 1 },
        { unique: true, sparse: true, name: "categories_slug_unique" },
      );
  }
  await categorySlugIndexPromise;
}

function categoryListingCounts(rows: Array<{ _id: ObjectId | string; count: number }>): Map<string, number> {
  return new Map(rows.map((row) => [idString(row._id), row.count]));
}

export async function listCategories(
  query: AdminCategoryListQuery,
): Promise<{ items: Array<Record<string, unknown>>; meta: PageMeta }> {
  const conditions: Filter<CategoryDocument>[] = [];
  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search), "i");
    conditions.push({ $or: [{ name: pattern }, { slug: pattern }] });
  }
  if (query.isActive !== undefined) {
    conditions.push({ isActive: query.isActive });
  }
  const filter: Filter<CategoryDocument> = conditions.length > 0 ? { $and: conditions } : {};

  const db = getDatabase();
  const categories = db.collection<CategoryDocument>("categories");
  const [rows, total] = await Promise.all([
    categories
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .toArray(),
    categories.countDocuments(filter),
  ]);

  const ids = objectIdValues(rows.map((row) => row._id));
  const countRows =
    ids.length > 0
      ? await db
          .collection<SellerListingDocument>("listings")
          .aggregate<{ _id: ObjectId | string; count: number }>([
            { $match: { categoryId: { $in: ids }, isDeleted: { $ne: true } } },
            { $group: { _id: "$categoryId", count: { $sum: 1 } } },
          ])
          .toArray()
      : [];
  const counts = categoryListingCounts(countRows);

  return {
    items: rows.map((category) => ({
      ...categoryDto(category),
      listingCount: counts.get(idString(category._id)) ?? 0,
    })),
    meta: pageMeta(query, total),
  };
}

async function findCategoryNameConflict(name: string, excludeId?: ObjectId): Promise<boolean> {
  const filter: Filter<CategoryDocument> = {
    name: { $regex: `^${escapeRegex(name)}$`, $options: "i" },
  };
  if (excludeId) filter._id = { $ne: excludeId };
  return (await getDatabase().collection<CategoryDocument>("categories").findOne(filter)) !== null;
}

async function findCategorySlugConflict(slug: string, excludeId?: ObjectId): Promise<boolean> {
  const filter: Filter<CategoryDocument> = { slug };
  if (excludeId) filter._id = { $ne: excludeId };
  return (await getDatabase().collection<CategoryDocument>("categories").findOne(filter)) !== null;
}

export async function createCategory(input: CategoryInput): Promise<Record<string, unknown>> {
  await ensureCategorySlugIndex();
  const categories = getDatabase().collection<CategoryDocument>("categories");

  if (await findCategoryNameConflict(input.name)) {
    throw new ApiError(409, "A category with this name already exists.");
  }
  const slug = input.slug ?? slugifyName(input.name);
  if (await findCategorySlugConflict(slug)) {
    throw new ApiError(409, "A category with this slug already exists.");
  }

  const now = new Date();
  const category: CategoryDocument = {
    _id: new ObjectId(),
    name: input.name,
    slug,
    description: input.description,
    image: input.image,
    isActive: input.isActive,
    createdAt: now,
    updatedAt: now,
  };

  try {
    await categories.insertOne(category);
  } catch (error) {
    if (isDuplicateKey(error)) {
      throw new ApiError(409, "A category with this name or slug already exists.");
    }
    throw error;
  }
  return { ...categoryDto(category), listingCount: 0 };
}

export async function updateCategory(
  categoryId: string,
  input: CategoryUpdateInput,
): Promise<Record<string, unknown>> {
  await ensureCategorySlugIndex();
  const categories = getDatabase().collection<CategoryDocument>("categories");
  const category = await categories.findOne({ _id: objectIdFromParam(categoryId, "categoryId") });
  if (!category) {
    throw new ApiError(404, "Category not found.");
  }

  const update: UpdateFilter<CategoryDocument> = { $set: { updatedAt: new Date() } };
  const setFields = update.$set as Record<string, unknown>;

  if (input.name !== undefined) {
    if (input.name !== category.name && (await findCategoryNameConflict(input.name, category._id))) {
      throw new ApiError(409, "A category with this name already exists.");
    }
    setFields.name = input.name;
  }

  let nextSlug: string | undefined;
  if (input.slug !== undefined) {
    nextSlug = input.slug;
  } else if (input.name !== undefined && input.name !== category.name) {
    nextSlug = slugifyName(input.name);
  }
  if (nextSlug !== undefined) {
    if (nextSlug !== category.slug && (await findCategorySlugConflict(nextSlug, category._id))) {
      throw new ApiError(409, "A category with this slug already exists.");
    }
    setFields.slug = nextSlug;
  }

  if (input.description !== undefined) setFields.description = input.description;
  if (input.image !== undefined) setFields.image = input.image;
  if (input.isActive !== undefined) setFields.isActive = input.isActive;

  try {
    await categories.updateOne({ _id: category._id }, update);
  } catch (error) {
    if (isDuplicateKey(error)) {
      throw new ApiError(409, "A category with this name or slug already exists.");
    }
    throw error;
  }

  const updated = await categories.findOne({ _id: category._id });
  if (!updated) {
    throw new ApiError(404, "Category not found.");
  }
  const count = await getDatabase()
    .collection<SellerListingDocument>("listings")
    .countDocuments({
      categoryId: { $in: [updated._id, idString(updated._id)] } as unknown as ObjectId,
      isDeleted: { $ne: true },
    });
  return { ...categoryDto(updated), listingCount: count };
}

export async function deleteCategory(categoryId: string): Promise<{ deleted: boolean }> {
  const db = getDatabase();
  const categories = db.collection<CategoryDocument>("categories");
  const category = await categories.findOne({ _id: objectIdFromParam(categoryId, "categoryId") });
  if (!category) {
    throw new ApiError(404, "Category not found.");
  }

  const dependentListings = await db
    .collection<SellerListingDocument>("listings")
    .countDocuments({
      categoryId: { $in: [category._id, idString(category._id)] } as unknown as ObjectId,
      isDeleted: { $ne: true },
    });
  if (dependentListings > 0) {
    throw new ApiError(
      409,
      "Category cannot be deleted while listings still depend on it.",
    );
  }

  const result = await categories.deleteOne({ _id: category._id });
  if (result.deletedCount !== 1) {
    throw new ApiError(409, "Category could not be deleted. Refresh and try again.");
  }
  return { deleted: true };
}

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------

export async function listOrders(
  query: AdminOrderListQuery,
): Promise<{ items: Array<Record<string, unknown>>; meta: PageMeta }> {
  const db = getDatabase();
  const conditions: Filter<AdminOrderDocument>[] = [];

  if (query.status) conditions.push({ status: query.status });
  if (query.paymentStatus) conditions.push({ paymentStatus: query.paymentStatus });
  if (query.from || query.to) {
    const range: Record<string, Date> = {};
    if (query.from) range.$gte = query.from;
    if (query.to) range.$lte = query.to;
    conditions.push({ createdAt: range });
  }

  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search), "i");
    const or: Filter<AdminOrderDocument>[] = [];

    if (/^[\da-f]{24}$/i.test(query.search)) {
      or.push({ _id: { $in: idCandidates(query.search) } });
    }

    const matchedUsers = await db
      .collection<AdminUserDocument>("users")
      .find({ $or: [{ name: pattern }, { email: pattern }, { businessName: pattern }] })
      .project<{ _id: ObjectId | string }>({ _id: 1 })
      .limit(100)
      .toArray();
    const userIds = idValues(
      matchedUsers.flatMap((user) => idCandidates(idString(user._id))),
    );
    if (userIds.length > 0) {
      or.push({ buyerId: { $in: userIds } }, { sellerId: { $in: userIds } });
    }

    const matchedListings = await db
      .collection<SellerListingDocument>("listings")
      .find({ title: pattern })
      .project<{ _id: ObjectId }>({ _id: 1 })
      .limit(100)
      .toArray();
    if (matchedListings.length > 0) {
      or.push({ listingId: { $in: matchedListings.map((listing) => listing._id) } });
    }

    conditions.push({
      $or: or.length > 0 ? or : [{ _id: { $in: [] as Array<ObjectId | string> } }],
    });
  }

  const filter: Filter<AdminOrderDocument> =
    conditions.length > 0 ? { $and: conditions } : {};

  const orders = db.collection<AdminOrderDocument>("orders");
  const [rows, total] = await Promise.all([
    orders
      .find(filter)
      .sort({ createdAt: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .toArray(),
    orders.countDocuments(filter),
  ]);

  return { items: await enrichOrders(rows, false), meta: pageMeta(query, total) };
}

function paymentDto(payment: PaymentDocument): Record<string, unknown> {
  return {
    id: idString(payment._id),
    transactionId: payment.transactionId,
    orderId: idString(payment.orderId),
    amount: payment.amount,
    method: payment.method,
    status: payment.status,
    createdAt: toIso(payment.createdAt),
    updatedAt: toIso(payment.updatedAt),
  };
}

export async function getOrderDetail(orderId: string): Promise<Record<string, unknown>> {
  const db = getDatabase();
  const order = await db
    .collection<AdminOrderDocument>("orders")
    .findOne({ _id: { $in: idCandidates(orderId) } });
  if (!order) {
    throw new ApiError(404, "Order not found.");
  }

  const [enriched] = await enrichOrders([order], true);
  const orderCandidates = idCandidates(idString(order._id));
  const [payments, reviews] = await Promise.all([
    db
      .collection<PaymentDocument>("payments")
      .find({ orderId: { $in: orderCandidates } })
      .sort({ createdAt: -1 })
      .toArray(),
    db
      .collection<BuyerReviewDocument>("reviews")
      .find({ orderId: { $in: orderCandidates } })
      .limit(1)
      .toArray(),
  ]);

  const review = reviews[0];
  return {
    ...enriched,
    payments: payments.map(paymentDto),
    review: review
      ? {
          id: idString(review._id),
          rating: review.rating,
          comment: review.comment,
          createdAt: toIso(review.createdAt),
        }
      : null,
  };
}

// ---------------------------------------------------------------------------
// Transactions (payments collection)
// ---------------------------------------------------------------------------

async function loadOrderSummaries(
  payments: PaymentDocument[],
): Promise<Map<string, Record<string, unknown>>> {
  const orderIds = idValues(
    payments.flatMap((payment) => idCandidates(idString(payment.orderId))),
  );
  if (orderIds.length === 0) return new Map();

  const db = getDatabase();
  const orders = await db
    .collection<AdminOrderDocument>("orders")
    .find({ _id: { $in: orderIds } })
    .toArray();
  const enriched = await enrichOrders(orders, false);
  return new Map(enriched.map((order) => [String(order.id), order]));
}

export async function listTransactions(
  query: AdminTransactionListQuery,
): Promise<{ items: Array<Record<string, unknown>>; meta: PageMeta }> {
  const conditions: Filter<PaymentDocument>[] = [];
  if (query.status) conditions.push({ status: query.status });
  if (query.method) conditions.push({ method: query.method });
  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search), "i");
    const or: Filter<PaymentDocument>[] = [{ transactionId: pattern }];
    if (/^[\da-f]{24}$/i.test(query.search)) {
      or.push({ orderId: { $in: idCandidates(query.search) } });
    }
    conditions.push({ $or: or });
  }
  const filter: Filter<PaymentDocument> = conditions.length > 0 ? { $and: conditions } : {};

  const payments = getDatabase().collection<PaymentDocument>("payments");
  const [rows, total] = await Promise.all([
    payments
      .find(filter)
      .sort({ createdAt: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .toArray(),
    payments.countDocuments(filter),
  ]);

  const summaries = await loadOrderSummaries(rows);
  return {
    items: rows.map((payment) => ({
      ...paymentDto(payment),
      order: summaries.get(idString(payment.orderId)) ?? null,
    })),
    meta: pageMeta(query, total),
  };
}

export async function getTransactionDetail(
  transactionParam: string,
): Promise<Record<string, unknown>> {
  const db = getDatabase();
  const payments = db.collection<PaymentDocument>("payments");
  const filter: Filter<PaymentDocument> = /^[\da-f]{24}$/i.test(transactionParam)
    ? { $or: [{ _id: new ObjectId(transactionParam) }, { transactionId: transactionParam }] }
    : { transactionId: transactionParam };

  const payment = await payments.findOne(filter);
  if (!payment) {
    throw new ApiError(404, "Transaction not found.");
  }

  const orderCandidates = idCandidates(idString(payment.orderId));
  const [order, relatedPayments] = await Promise.all([
    db.collection<AdminOrderDocument>("orders").findOne({ _id: { $in: orderCandidates } }),
    payments.find({ orderId: { $in: orderCandidates } }).sort({ createdAt: -1 }).toArray(),
  ]);

  const enrichedOrder = order ? (await enrichOrders([order], true))[0] : null;
  return {
    ...paymentDto(payment),
    gatewayResponse: payment.gatewayResponse ?? null,
    order: enrichedOrder,
    payments: relatedPayments.map(paymentDto),
  };
}

// ---------------------------------------------------------------------------
// Reviews
// ---------------------------------------------------------------------------

async function enrichReviews(
  reviews: BuyerReviewDocument[],
): Promise<Array<Record<string, unknown>>> {
  const db = getDatabase();
  const listingIds = objectIdValues(reviews.map((review) => review.listingId));
  const userIds = idValues([
    ...reviews.flatMap((review) => idCandidates(idString(review.reviewerId))),
    ...reviews.flatMap((review) => idCandidates(idString(review.sellerId))),
  ]);

  const [listings, users] = await Promise.all([
    listingIds.length > 0
      ? db
          .collection<SellerListingDocument>("listings")
          .find({ _id: { $in: listingIds } })
          .toArray()
      : Promise.resolve([]),
    userIds.length > 0
      ? db.collection<AdminUserDocument>("users").find({ _id: { $in: userIds } }).toArray()
      : Promise.resolve([]),
  ]);

  const listingsById = new Map(listings.map((listing) => [idString(listing._id), listing]));
  const usersById = new Map(users.map((user) => [idString(user._id), user]));

  return reviews.map((review) => {
    const listing = listingsById.get(idString(review.listingId));
    const reviewer = usersById.get(idString(review.reviewerId));
    const seller = usersById.get(idString(review.sellerId));
    return {
      id: idString(review._id),
      orderId: idString(review.orderId),
      listingId: idString(review.listingId),
      reviewerId: idString(review.reviewerId),
      sellerId: idString(review.sellerId),
      rating: review.rating,
      comment: review.comment,
      createdAt: toIso(review.createdAt),
      listing: listing
        ? {
            id: idString(listing._id),
            title: listing.title,
            image: listing.images[0] ?? null,
          }
        : null,
      reviewer: reviewer
        ? {
            id: idString(reviewer._id),
            name: reviewer.name ?? "",
            email: reviewer.email ?? "",
            image: reviewer.image ?? null,
          }
        : null,
      seller: seller
        ? {
            id: idString(seller._id),
            name: seller.name ?? "",
            businessName: seller.businessName ?? "",
          }
        : null,
    };
  });
}

export async function listReviews(
  query: AdminReviewListQuery,
): Promise<{ items: Array<Record<string, unknown>>; meta: PageMeta }> {
  const filter: Filter<BuyerReviewDocument> = {};
  if (query.rating !== undefined) filter.rating = query.rating;
  if (query.listingId) {
    filter.listingId = { $in: idCandidates(query.listingId) };
  }

  const reviews = getDatabase().collection<BuyerReviewDocument>("reviews");
  const [rows, total] = await Promise.all([
    reviews
      .find(filter)
      .sort({ createdAt: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .toArray(),
    reviews.countDocuments(filter),
  ]);

  return { items: await enrichReviews(rows), meta: pageMeta(query, total) };
}

export async function getReviewDetail(reviewId: string): Promise<Record<string, unknown>> {
  const db = getDatabase();
  const review = await db
    .collection<BuyerReviewDocument>("reviews")
    .findOne({ _id: objectIdFromParam(reviewId, "reviewId") });
  if (!review) {
    throw new ApiError(404, "Review not found.");
  }

  const [enriched] = await enrichReviews([review]);
  const order = await db
    .collection<AdminOrderDocument>("orders")
    .findOne({ _id: { $in: idCandidates(idString(review.orderId)) } });

  return {
    ...enriched,
    order: order
      ? {
          id: idString(order._id),
          status: order.status,
          paymentStatus: order.paymentStatus,
          amount: order.amount,
          createdAt: toIso(order.createdAt),
        }
      : null,
  };
}

export async function removeReview(reviewId: string): Promise<{ deleted: boolean }> {
  const reviews = getDatabase().collection<BuyerReviewDocument>("reviews");
  const result = await reviews.deleteOne({ _id: objectIdFromParam(reviewId, "reviewId") });
  if (result.deletedCount !== 1) {
    throw new ApiError(404, "Review not found.");
  }
  return { deleted: true };
}

export { applicationDto };
