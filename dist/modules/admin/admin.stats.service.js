import { getDatabase } from "../../config/db.js";
import { enrichApplications, enrichOrders, rollingMonthKeys, startOfRollingYear, userDto, } from "./admin.shared.js";
function monthMap(keys, defaultValue) {
    return new Map(keys.map((key) => [key, defaultValue()]));
}
/**
 * Verified revenue pipeline.
 *
 * - Only `payments.status === "paid"` records count; pending/failed
 *   payments are excluded.
 * - Duplicate paid records for the same order are collapsed to a single
 *   amount (the earliest paid record wins), matching the documented
 *   "one successful payment per order" rule.
 * - The linked order must exist, be `paymentStatus: "paid"` and must not be
 *   `cancelled`, so cancelled orders never count even if a stale paid payment
 *   record remains.
 * - Revenue is bucketed by the paid payment's `createdAt` (UTC) because the
 *   payments schema has no `paidAt` field.
 */
function verifiedPaidPipeline(fromDate) {
    const firstMatch = { status: "paid" };
    if (fromDate) {
        firstMatch.createdAt = { $gte: fromDate };
    }
    return [
        { $match: firstMatch },
        { $sort: { createdAt: 1 } },
        {
            $group: {
                _id: "$orderId",
                amount: { $first: "$amount" },
                paidAt: { $first: "$createdAt" },
            },
        },
        {
            $lookup: {
                from: "orders",
                let: { orderRef: "$_id" },
                pipeline: [
                    {
                        $match: {
                            $expr: { $eq: [{ $toString: "$_id" }, { $toString: "$$orderRef" }] },
                        },
                    },
                    {
                        $match: {
                            paymentStatus: "paid",
                            status: { $nin: ["cancelled"] },
                        },
                    },
                    { $project: { _id: 1 } },
                ],
                as: "order",
            },
        },
        { $match: { "order.0": { $exists: true } } },
        { $project: { amount: 1, paidAt: 1 } },
    ];
}
export async function getAdminStats() {
    const db = getDatabase();
    const now = new Date();
    const rollingStart = startOfRollingYear(now);
    const months = rollingMonthKeys(now);
    const [userRows, pendingApplications, totalApplications, applicationTrendRows, listingRows, orderStatusRows, totalOrders, monthlyOrderRows, monthlyListingRows, revenueTotalRows, monthlyRevenueRows, popularCategoryRows, recentUserRows, recentOrderRows, recentApplicationRows, totalReviews, totalPayments,] = await Promise.all([
        db
            .collection("users")
            .aggregate([
            {
                $group: {
                    _id: null,
                    totalUsers: { $sum: 1 },
                    totalBuyers: {
                        $sum: {
                            $cond: [{ $eq: ["$role", "buyer"] }, 1, 0],
                        },
                    },
                    totalSellers: { $sum: { $cond: [{ $eq: ["$role", "seller"] }, 1, 0] } },
                    totalAdmins: { $sum: { $cond: [{ $eq: ["$role", "admin"] }, 1, 0] } },
                    bannedUsers: {
                        $sum: {
                            $cond: [
                                { $or: [{ $eq: ["$isBanned", true] }, { $eq: ["$isBan", true] }] },
                                1,
                                0,
                            ],
                        },
                    },
                    approvedSellers: {
                        $sum: {
                            $cond: [
                                {
                                    $and: [
                                        { $eq: ["$role", "seller"] },
                                        { $eq: ["$sellerStatus", "approved"] },
                                    ],
                                },
                                1,
                                0,
                            ],
                        },
                    },
                    pendingSellerAccounts: {
                        $sum: {
                            $cond: [
                                {
                                    $and: [
                                        { $eq: ["$role", "seller"] },
                                        { $eq: ["$sellerStatus", "pending"] },
                                    ],
                                },
                                1,
                                0,
                            ],
                        },
                    },
                },
            },
        ])
            .toArray(),
        db
            .collection("sellerApplications")
            .countDocuments({ status: "pending" }),
        db.collection("sellerApplications").countDocuments({}),
        db
            .collection("sellerApplications")
            .aggregate([
            { $match: { createdAt: { $gte: rollingStart } } },
            {
                $group: {
                    _id: {
                        month: {
                            $dateToString: { format: "%Y-%m", date: "$createdAt", timezone: "UTC" },
                        },
                        status: "$status",
                    },
                    count: { $sum: 1 },
                },
            },
        ])
            .toArray(),
        db
            .collection("listings")
            .aggregate([
            { $match: { isDeleted: { $ne: true } } },
            {
                $group: {
                    _id: null,
                    totalListings: { $sum: 1 },
                    pendingListings: { $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] } },
                    approvedListings: {
                        $sum: { $cond: [{ $in: ["$status", ["active", "approved"]] }, 1, 0] },
                    },
                    activeListings: { $sum: { $cond: [{ $eq: ["$status", "active"] }, 1, 0] } },
                    rejectedListings: { $sum: { $cond: [{ $eq: ["$status", "rejected"] }, 1, 0] } },
                    soldListings: { $sum: { $cond: [{ $eq: ["$status", "sold"] }, 1, 0] } },
                    featuredListings: {
                        $sum: { $cond: [{ $eq: ["$isFeatured", true] }, 1, 0] },
                    },
                },
            },
        ])
            .toArray(),
        db
            .collection("orders")
            .aggregate([
            { $group: { _id: "$status", count: { $sum: 1 } } },
            { $sort: { _id: 1 } },
        ])
            .toArray(),
        db.collection("orders").countDocuments({}),
        db
            .collection("orders")
            .aggregate([
            { $match: { createdAt: { $gte: rollingStart } } },
            {
                $group: {
                    _id: {
                        $dateToString: { format: "%Y-%m", date: "$createdAt", timezone: "UTC" },
                    },
                    orders: { $sum: 1 },
                },
            },
        ])
            .toArray(),
        db
            .collection("listings")
            .aggregate([
            { $match: { createdAt: { $gte: rollingStart }, isDeleted: { $ne: true } } },
            {
                $group: {
                    _id: {
                        $dateToString: { format: "%Y-%m", date: "$createdAt", timezone: "UTC" },
                    },
                    listings: { $sum: 1 },
                },
            },
        ])
            .toArray(),
        db
            .collection("payments")
            .aggregate([
            ...verifiedPaidPipeline(),
            {
                $group: {
                    _id: null,
                    totalRevenue: { $sum: "$amount" },
                    paidOrders: { $sum: 1 },
                },
            },
        ])
            .toArray(),
        db
            .collection("payments")
            .aggregate(verifiedPaidPipeline(rollingStart))
            .toArray()
            .then((rows) => {
            const byMonth = new Map();
            for (const row of rows) {
                if (!(row.paidAt instanceof Date) || Number.isNaN(row.paidAt.getTime()))
                    continue;
                const key = `${row.paidAt.getUTCFullYear()}-${String(row.paidAt.getUTCMonth() + 1).padStart(2, "0")}`;
                const current = byMonth.get(key) ?? { revenue: 0, paidOrders: 0 };
                current.revenue += typeof row.amount === "number" ? row.amount : 0;
                current.paidOrders += 1;
                byMonth.set(key, current);
            }
            return [...byMonth.entries()].map(([month, value]) => ({
                _id: month,
                revenue: value.revenue,
                paidOrders: value.paidOrders,
            }));
        }),
        db
            .collection("listings")
            .aggregate([
            { $match: { isDeleted: { $ne: true } } },
            {
                $group: {
                    _id: "$categoryId",
                    listings: { $sum: 1 },
                    activeListings: { $sum: { $cond: [{ $eq: ["$status", "active"] }, 1, 0] } },
                    soldListings: { $sum: { $cond: [{ $eq: ["$status", "sold"] }, 1, 0] } },
                },
            },
            { $sort: { listings: -1, _id: 1 } },
            { $limit: 5 },
            {
                $lookup: {
                    from: "categories",
                    localField: "_id",
                    foreignField: "_id",
                    as: "category",
                },
            },
            {
                $project: {
                    _id: 1,
                    listings: 1,
                    activeListings: 1,
                    soldListings: 1,
                    name: {
                        $ifNull: [{ $arrayElemAt: ["$category.name", 0] }, "Uncategorized"],
                    },
                    slug: { $arrayElemAt: ["$category.slug", 0] },
                    image: { $arrayElemAt: ["$category.image", 0] },
                },
            },
        ])
            .toArray(),
        db
            .collection("users")
            .find({})
            .sort({ createdAt: -1, _id: -1 })
            .limit(5)
            .toArray(),
        db
            .collection("orders")
            .find({})
            .sort({ createdAt: -1 })
            .limit(5)
            .toArray(),
        db
            .collection("sellerApplications")
            .find({})
            .sort({ createdAt: -1 })
            .limit(5)
            .toArray(),
        db.collection("reviews").countDocuments({}),
        db.collection("payments").countDocuments({}),
    ]);
    const userStats = userRows[0];
    const listingStats = listingRows[0];
    const revenueTotal = revenueTotalRows[0];
    const monthlyOrdersMap = new Map(monthlyOrderRows.map((row) => [row._id, row.orders ?? 0]));
    const monthlyListingsMap = new Map(monthlyListingRows.map((row) => [row._id, row.listings ?? 0]));
    const monthlyRevenueMap = new Map(monthlyRevenueRows.map((row) => [row._id, { revenue: row.revenue, paidOrders: row.paidOrders }]));
    const applicationTrendMap = monthMap(months, () => ({
        pending: 0,
        approved: 0,
        rejected: 0,
    }));
    for (const row of applicationTrendRows) {
        const bucket = applicationTrendMap.get(row._id.month);
        if (!bucket)
            continue;
        if (row._id.status === "pending")
            bucket.pending += row.count;
        else if (row._id.status === "approved")
            bucket.approved += row.count;
        else if (row._id.status === "rejected")
            bucket.rejected += row.count;
    }
    const [recentOrders, recentApplications] = await Promise.all([
        enrichOrders(recentOrderRows, false),
        enrichApplications(recentApplicationRows),
    ]);
    const monthlyRevenue = months.map((month) => ({
        month,
        revenue: monthlyRevenueMap.get(month)?.revenue ?? 0,
        paidOrders: monthlyRevenueMap.get(month)?.paidOrders ?? 0,
    }));
    const monthlyOrders = months.map((month) => ({
        month,
        orders: monthlyOrdersMap.get(month) ?? 0,
    }));
    const monthlyListings = months.map((month) => ({
        month,
        listings: monthlyListingsMap.get(month) ?? 0,
    }));
    const applicationTrends = months.map((month) => ({
        month,
        ...(applicationTrendMap.get(month) ?? { pending: 0, approved: 0, rejected: 0 }),
    }));
    const totalUsers = userStats?.totalUsers ?? 0;
    const totalBuyers = userStats?.totalBuyers ?? 0;
    const totalSellers = userStats?.totalSellers ?? 0;
    const totalListings = listingStats?.totalListings ?? 0;
    const pendingListings = listingStats?.pendingListings ?? 0;
    const approvedListings = listingStats?.approvedListings ?? 0;
    const rejectedListings = listingStats?.rejectedListings ?? 0;
    return {
        // Flat summary values for dashboard cards.
        totalUsers,
        totalBuyers,
        totalSellers,
        totalAdmins: userStats?.totalAdmins ?? 0,
        bannedUsers: userStats?.bannedUsers ?? 0,
        pendingSellerApplications: pendingApplications,
        totalListings,
        pendingListings,
        approvedListings,
        rejectedListings,
        totalOrders,
        totalRevenue: revenueTotal?.totalRevenue ?? 0,
        // Grouped sections.
        users: {
            total: totalUsers,
            buyers: totalBuyers,
            sellers: totalSellers,
            admins: userStats?.totalAdmins ?? 0,
            banned: userStats?.bannedUsers ?? 0,
            approvedSellers: userStats?.approvedSellers ?? 0,
            pendingSellerAccounts: userStats?.pendingSellerAccounts ?? 0,
        },
        sellers: {
            approved: userStats?.approvedSellers ?? 0,
            pendingAccounts: userStats?.pendingSellerAccounts ?? 0,
            pendingApplications,
            totalApplications,
        },
        listings: {
            total: totalListings,
            pending: pendingListings,
            approved: approvedListings,
            active: listingStats?.activeListings ?? 0,
            rejected: rejectedListings,
            sold: listingStats?.soldListings ?? 0,
            featured: listingStats?.featuredListings ?? 0,
        },
        orders: {
            total: totalOrders,
            statusDistribution: orderStatusRows.map((row) => ({
                status: row._id,
                count: row.count,
            })),
        },
        payments: {
            totalTransactions: totalPayments,
            paidOrders: revenueTotal?.paidOrders ?? 0,
        },
        reviews: {
            total: totalReviews,
        },
        revenue: {
            /**
             * Verified revenue: payments with status "paid", deduplicated per order
             * (one amount counted per orderId), grouped by payment createdAt (UTC)
             * because the payments schema has no paidAt field.
             */
            totalVerified: revenueTotal?.totalRevenue ?? 0,
            monthly: monthlyRevenue,
        },
        monthlyOrders,
        monthlyListings,
        applicationTrends,
        popularCategories: popularCategoryRows.map((row) => ({
            categoryId: row._id,
            name: row.name,
            slug: row.slug ?? null,
            image: row.image ?? null,
            listings: row.listings,
            activeListings: row.activeListings,
            soldListings: row.soldListings,
        })),
        recentUsers: recentUserRows.map(userDto),
        recentOrders,
        recentApplications,
    };
}
