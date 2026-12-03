import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { ResultSetHeader, RowDataPacket } from "mysql2";
import pool from "@/app/lib/db";
import { verifySessionToken } from "@/app/lib/auth";
import {
  createPayHereCheckoutHash,
  parseAmountToCents,
  PAYHERE_SANDBOX_CHECKOUT_URL,
} from "@/app/lib/payhere";


interface CheckoutOrderRow extends RowDataPacket {
  order_id: number;
  user_id: number;
  total_amount: string | number;
  payment_status: string;
  name: string;
  email: string;
}

interface ExistingPaymentRow extends RowDataPacket {
  payment_id: number;
}

interface PaidPaymentRow extends RowDataPacket {
  payment_id: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requiredText(value: unknown, maxLength: number) {
  if (typeof value !== "string") return "";
  const text = value.trim();
  return text.length > 0 && text.length <= maxLength ? text : "";
}

function getPublicBaseUrl(value: string | undefined) {
  if (!value) return null;

  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    ) {
      return null;
    }

    return url.origin;
  } catch {
    return null;
  }
}

export async function POST(request: NextRequest) {
  const merchantId = process.env.PAYHERE_MERCHANT_ID;
  const merchantSecret = process.env.PAYHERE_MERCHANT_SECRET;
  const baseUrl = getPublicBaseUrl(process.env.APP_BASE_URL);

  if (
    !merchantId ||
    !/^\d{1,20}$/.test(merchantId) ||
    !merchantSecret ||
    merchantSecret.length > 128 ||
    !baseUrl
  ) {
    return NextResponse.json(
      { success: false, message: "PayHere checkout is not configured." },
      { status: 503 }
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

  if (!isRecord(body)) {
    return NextResponse.json(
      { success: false, message: "Invalid checkout request." },
      { status: 400 }
    );
  }

  const orderId = Number(body.order_id);
  const phone = requiredText(body.phone, 30);
  const address = requiredText(body.address, 200);
  const city = requiredText(body.city, 100);

  if (
    !Number.isSafeInteger(orderId) ||
    orderId <= 0 ||
    !phone ||
    !/^\+?[0-9][0-9 ()-]{6,24}$/.test(phone) ||
    !address ||
    !city
  ) {
    return NextResponse.json(
      { success: false, message: "Valid order and Sri Lankan billing details are required." },
      { status: 400 }
    );
  }

  const cookieStore = await cookies();
  const token = cookieStore.get("master_market_session")?.value;
  const customer = token ? await verifySessionToken(token) : null;

  if (!customer || customer.role !== "customer") {
    return NextResponse.json(
      { success: false, message: "Please login as a customer." },
      { status: 401 }
    );
  }

  const connection = await pool.getConnection();
  let transactionStarted = false;

  try {
    await connection.beginTransaction();
    transactionStarted = true;

    const [orders] = await connection.execute<CheckoutOrderRow[]>(
      `SELECT o.order_id, o.user_id, o.total_amount, o.payment_status,
              u.name, u.email
       FROM orders o
       INNER JOIN users u ON u.user_id = o.user_id
       WHERE o.order_id = ? AND o.user_id = ? AND u.role = 'customer'
       FOR UPDATE`,
      [orderId, customer.user_id]
    );

    if (orders.length !== 1) {
      await connection.rollback();
      transactionStarted = false;
      return NextResponse.json(
        { success: false, message: "Order not found." },
        { status: 404 }
      );
    }

    const order = orders[0];
    if (order.payment_status === "paid" || order.payment_status === "chargeback") {
      await connection.rollback();
      transactionStarted = false;
      return NextResponse.json(
        { success: false, message: "This order cannot be paid again." },
        { status: 409 }
      );
    }

    const amount = parseAmountToCents(order.total_amount);
    if (!amount || amount.cents <= 0) {
      throw new Error("Order amount is invalid.");
    }

    const [paidPayments] = await connection.execute<PaidPaymentRow[]>(
      `SELECT payment_id
       FROM payments
       WHERE order_id = ? AND payment_status = 'paid'
       LIMIT 1
       FOR UPDATE`,
      [orderId]
    );

    if (paidPayments.length > 0) {
      await connection.execute(
        `UPDATE orders SET payment_status = 'paid' WHERE order_id = ?`,
        [orderId]
      );
      await connection.commit();
      transactionStarted = false;
      return NextResponse.json(
        { success: false, message: "This order has already been paid." },
        { status: 409 }
      );
    }

    const [pendingPayments] = await connection.execute<ExistingPaymentRow[]>(
      `SELECT payment_id
       FROM payments
       WHERE order_id = ?
         AND payment_gateway = 'PayHere'
         AND currency = 'LKR'
         AND amount = ?
         AND payment_status = 'pending'
       ORDER BY payment_id DESC
       LIMIT 1
       FOR UPDATE`,
      [orderId, amount.formatted]
    );

    let paymentId: number;
    if (pendingPayments.length > 0) {
      paymentId = pendingPayments[0].payment_id;
    } else {
      const [result] = await connection.execute<ResultSetHeader>(
        `INSERT INTO payments
         (order_id, payment_gateway, payment_method, amount, currency, payment_status)
         VALUES (?, 'PayHere', NULL, ?, 'LKR', 'pending')`,
        [orderId, amount.formatted]
      );
      paymentId = result.insertId;
    }

    await connection.execute(
      `UPDATE orders
       SET payment_status = 'pending'
       WHERE order_id = ?`,
      [orderId]
    );

    await connection.commit();
    transactionStarted = false;

    const nameParts = order.name.trim().split(/\s+/);
    const firstName = nameParts.shift() || "Customer";
    const lastName = nameParts.join(" ") || firstName;
    const orderIdText = String(order.order_id);
    const paymentFields = {
      merchant_id: merchantId,
      return_url: `${baseUrl}/orders/${orderId}?payment=return`,
      cancel_url: `${baseUrl}/orders/${orderId}?payment=cancel`,
      notify_url: `${baseUrl}/api/payments/notify`,
      first_name: firstName,
      last_name: lastName,
      email: order.email,
      phone,
      address,
      city,
      country: "Sri Lanka",
      order_id: orderIdText,
      items: `Master Market Order #${orderIdText}`,
      currency: "LKR",
      amount: amount.formatted,
      custom_1: String(paymentId),
      hash: createPayHereCheckoutHash(
        merchantId,
        orderIdText,
        amount.formatted,
        "LKR",
        merchantSecret
      ),
    };

    return NextResponse.json({
      success: true,
      checkout_url: PAYHERE_SANDBOX_CHECKOUT_URL,
      fields: paymentFields,
    });
  } catch (error) {
    if (transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Payment checkout rollback error:", rollbackError);
      }
    }
    console.error("Payment checkout error:", error);
    return NextResponse.json(
      { success: false, message: "Unable to start PayHere checkout." },
      { status: 500 }
    );
  } finally {
    connection.release();
  }
}
