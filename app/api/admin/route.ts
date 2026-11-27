import { NextRequest, NextResponse } from "next/server";
import pool from "@/app/lib/db";
import { verifySessionToken } from "@/app/lib/auth";
import { RowDataPacket } from "mysql2";

export async function GET(request: NextRequest) {
  try {
    const token = request.cookies.get("master_market_session")?.value;
    if (!token) {
      return NextResponse.json(
        { success: false, message: "Please login first." },
        { status: 401 }
      );
    }

    const admin = await verifySessionToken(token);
    if (!admin || admin.role !== "admin") {
      return NextResponse.json(
        { success: false, message: "Admin access required." },
        { status: 403 }
      );
    }

    const [[userCount], [creatorCount], [productCount], [orderCount], [payments]] =
      await Promise.all([
        pool.execute<RowDataPacket[]>(
          "SELECT COUNT(*) AS count FROM users"
        ),
        pool.execute<RowDataPacket[]>(
          "SELECT COUNT(*) AS count FROM users WHERE role = 'creator'"
        ),
        pool.execute<RowDataPacket[]>(
          "SELECT COUNT(*) AS count FROM products"
        ),
        pool.execute<RowDataPacket[]>(
          "SELECT COUNT(*) AS count FROM orders"
        ),
        pool.execute<RowDataPacket[]>(
          `SELECT payment_id, order_id, payment_gateway, amount,
                  currency, payment_status
           FROM payments
           ORDER BY payment_id DESC
           LIMIT 50`
        ),
      ]);

    return NextResponse.json({
      success: true,
      stats: {
        users: userCount[0].count,
        creators: creatorCount[0].count,
        products: productCount[0].count,
        orders: orderCount[0].count,
      },
      payments,
    });
  } catch (error) {
    console.error("Admin dashboard error:", error);
    return NextResponse.json(
      { success: false, message: "Unable to load admin dashboard." },
      { status: 500 }
    );
  }
}
