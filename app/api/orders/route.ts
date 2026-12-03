import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import pool from "@/app/lib/db";
import { verifySessionToken } from "@/app/lib/auth";
import { parseAmountToCents } from "@/app/lib/payhere";
import { ResultSetHeader, RowDataPacket } from "mysql2";


const MAX_ORDER_CENTS = 9_999_999_999;

type ProductRow = RowDataPacket & {
  product_id: number;
  price: string | number;
};

type OrderItemInput = {
  product_id: unknown;
  quantity: unknown;
};

class InvalidOrderError extends Error {}

async function getCustomer() {
  const cookieStore = await cookies();
  const token = cookieStore.get("master_market_session")?.value;

  if (!token) return null;

  const user = await verifySessionToken(token);
  if (!user || user.role !== "customer") return null;

  return user;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function GET(request: NextRequest) {
  try {
    const customer = await getCustomer();

    if (!customer) {
      return NextResponse.json(
        { success: false, message: "Please login as a customer." },
        { status: 401 }
      );
    }

    const orderIdParam = new URL(request.url).searchParams.get("order_id");

    if (orderIdParam) {
      if (!/^[1-9]\d*$/.test(orderIdParam)) {
        return NextResponse.json(
          { success: false, message: "Invalid order ID." },
          { status: 400 }
        );
      }

      const orderId = Number(orderIdParam);
      if (!Number.isSafeInteger(orderId)) {
        return NextResponse.json(
          { success: false, message: "Invalid order ID." },
          { status: 400 }
        );
      }

      const [orders] = await pool.execute<RowDataPacket[]>(
        `SELECT order_id, total_amount, payment_status, order_date
         FROM orders
         WHERE order_id = ? AND user_id = ?
         LIMIT 1`,
        [orderId, customer.user_id]
      );

      if (orders.length === 0) {
        return NextResponse.json(
          { success: false, message: "Order not found." },
          { status: 404 }
        );
      }

      const [items] = await pool.execute<RowDataPacket[]>(
        `SELECT oi.order_item_id, oi.product_id, oi.quantity, oi.price,
                p.product_name
         FROM order_items oi
         JOIN products p ON p.product_id = oi.product_id
         WHERE oi.order_id = ?
         ORDER BY oi.order_item_id`,
        [orderId]
      );

      const [payments] = await pool.execute<RowDataPacket[]>(
        `SELECT payment_id, payment_gateway, payment_method, amount, currency,
                payment_status, transaction_id, created_at
         FROM payments
         WHERE order_id = ?
         ORDER BY payment_id DESC`,
        [orderId]
      );

      const [files] = await pool.execute<RowDataPacket[]>(
        `SELECT DISTINCT pf.file_id, pf.file_name, pf.product_id
         FROM product_files pf
         INNER JOIN order_items oi ON oi.product_id = pf.product_id
         WHERE oi.order_id = ?
         ORDER BY pf.file_id`,
        [orderId]
      );

      return NextResponse.json({
        success: true,
        order: orders[0],
        items,
        payments,
        files,
      });
    }

    const [orders] = await pool.execute<RowDataPacket[]>(
      `SELECT order_id, total_amount, payment_status, order_date
       FROM orders
       WHERE user_id = ?
       ORDER BY order_id DESC
       LIMIT 100`,
      [customer.user_id]
    );

    return NextResponse.json({ success: true, orders });
  } catch (error) {
    console.error("Order retrieval error:", error);
    return NextResponse.json(
      { success: false, message: "Unable to load orders." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const customer = await getCustomer();
  if (!customer) {
    return NextResponse.json(
      { success: false, message: "Please login as a customer." },
      { status: 401 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, message: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  if (!isRecord(body) || !Array.isArray(body.items)) {
    return NextResponse.json(
      { success: false, message: "Invalid order items." },
      { status: 400 }
    );
  }

  const inputItems = body.items as OrderItemInput[];
  if (inputItems.length === 0 || inputItems.length > 50) {
    return NextResponse.json(
      { success: false, message: "Invalid order items." },
      { status: 400 }
    );
  }

  const quantities = new Map<number, number>();
  for (const item of inputItems) {
    if (!isRecord(item)) {
      return NextResponse.json(
        { success: false, message: "Invalid order items." },
        { status: 400 }
      );
    }

    const productId = Number(item.product_id);
    const quantity = Number(item.quantity);
    const combinedQuantity = (quantities.get(productId) || 0) + quantity;

    if (
      !Number.isSafeInteger(productId) ||
      productId <= 0 ||
      !Number.isSafeInteger(quantity) ||
      quantity <= 0 ||
      combinedQuantity > 100
    ) {
      return NextResponse.json(
        { success: false, message: "Invalid product or quantity." },
        { status: 400 }
      );
    }

    quantities.set(productId, combinedQuantity);
  }

  const productIds = Array.from(quantities.keys());
  const placeholders = productIds.map(() => "?").join(",");
  const connection = await pool.getConnection();
  let transactionStarted = false;

  try {
    await connection.beginTransaction();
    transactionStarted = true;

    const [products] = await connection.execute<ProductRow[]>(
      `SELECT product_id, price
       FROM products
       WHERE product_id IN (${placeholders})
       ORDER BY product_id
       FOR UPDATE`,
      productIds
    );

    if (products.length !== productIds.length) {
      throw new InvalidOrderError("One or more products were not found.");
    }

    const orderItems = products.map((product) => {
      const quantity = quantities.get(product.product_id);
      const price = parseAmountToCents(product.price);

      if (!quantity || !price || price.cents <= 0) {
        throw new InvalidOrderError("One or more product prices are invalid.");
      }

      return {
        product_id: product.product_id,
        quantity,
        price_cents: price.cents,
      };
    });

    const totalCents = orderItems.reduce(
      (total, item) => total + item.price_cents * item.quantity,
      0
    );

    if (
      !Number.isSafeInteger(totalCents) ||
      totalCents <= 0 ||
      totalCents > MAX_ORDER_CENTS
    ) {
      throw new InvalidOrderError("Order total is invalid.");
    }

    const totalAmount = (totalCents / 100).toFixed(2);
    const [orderResult] = await connection.execute<ResultSetHeader>(
      `INSERT INTO orders (user_id, total_amount, payment_status)
       VALUES (?, ?, 'pending')`,
      [customer.user_id, totalAmount]
    );
    const orderId = orderResult.insertId;

    for (const item of orderItems) {
      await connection.execute(
        `INSERT INTO order_items (order_id, product_id, quantity, price)
         VALUES (?, ?, ?, ?)`,
        [
          orderId,
          item.product_id,
          item.quantity,
          (item.price_cents / 100).toFixed(2),
        ]
      );
    }

    await connection.commit();
    transactionStarted = false;

    return NextResponse.json(
      {
        success: true,
        message: "Order created successfully.",
        order_id: orderId,
        total_amount: totalAmount,
        items: orderItems.map((item) => ({
          product_id: item.product_id,
          quantity: item.quantity,
          price: (item.price_cents / 100).toFixed(2),
        })),
      },
      { status: 201 }
    );
  } catch (error) {
    if (transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Order creation rollback error:", rollbackError);
      }
    }

    if (error instanceof InvalidOrderError) {
      return NextResponse.json(
        { success: false, message: error.message },
        { status: 400 }
      );
    }

    console.error("Order creation error:", error);
    return NextResponse.json(
      { success: false, message: "Unable to create order." },
      { status: 500 }
    );
  } finally {
    connection.release();
  }
}
