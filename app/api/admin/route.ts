import { NextRequest, NextResponse } from "next/server";
import pool from "@/app/lib/db";
import { getCurrentAdmin } from "@/app/lib/adminAuth";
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

    const admin = await getCurrentAdmin(token);
    if (!admin) {
      return NextResponse.json(
        { success: false, message: "Admin access required." },
        { status: 403 }
      );
    }

    const [
      [userCount],
      [creatorCount],
      [productCount],
      [orderCount],
      [payments],
      [orders],
    ] =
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
          `SELECT payment_id, order_id, payment_gateway, payment_method,
                  amount, currency, payment_status, transaction_id, created_at
           FROM payments
           ORDER BY payment_id DESC
           LIMIT 50`
        ),
        pool.execute<RowDataPacket[]>(
          `SELECT o.order_id, o.user_id, u.name, u.email,
                  o.total_amount, o.payment_status,
                  o.order_date
           FROM orders o
           INNER JOIN users u ON u.user_id = o.user_id
           ORDER BY o.order_id DESC
           LIMIT 100`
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
      orders,
    });
  } catch (error) {
    console.error("Admin dashboard error:", error);
    return NextResponse.json(
      { success: false, message: "Unable to load admin dashboard." },
      { status: 500 }
    );
  }
}
