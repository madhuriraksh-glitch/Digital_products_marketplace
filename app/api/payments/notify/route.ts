import { NextRequest, NextResponse } from "next/server";
import { ResultSetHeader, RowDataPacket } from "mysql2";
import pool from "@/app/lib/db";
import {
  parseAmountToCents,
  verifyPayHereNotificationHash,
} from "@/app/lib/payhere";

interface NotificationOrderRow extends RowDataPacket {
  order_id: number;
  total_amount: string | number;
}

interface NotificationPaymentRow extends RowDataPacket {
  payment_id: number;
  amount: string | number;
  currency: string;
  payment_status: string | null;
  transaction_id: string | null;
}

interface PaymentCountsRow extends RowDataPacket {
  paid_count: number;
  pending_count: number;
  chargeback_count: number;
  latest_status: string | null;
}

function getSingleField(form: FormData, name: string) {
  const values = form.getAll(name);
  if (values.length !== 1 || typeof values[0] !== "string") return null;
  return values[0];
}

export async function POST(request: NextRequest) {
  const merchantId = process.env.PAYHERE_MERCHANT_ID;
  const merchantSecret = process.env.PAYHERE_MERCHANT_SECRET;

  if (!merchantId || !merchantSecret) {
    return new NextResponse("Payment notification is not configured.", {
      status: 503,
    });
  }

  if (
    !request.headers
      .get("content-type")
      ?.toLowerCase()
      .startsWith("application/x-www-form-urlencoded")
  ) {
    return new NextResponse("Invalid notification format.", { status: 415 });
  }

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > 16_384) {
    return new NextResponse("Notification is too large.", { status: 413 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return new NextResponse("Invalid notification format.", { status: 400 });
  }

  const receivedMerchantId = getSingleField(form, "merchant_id");
  const orderIdValue = getSingleField(form, "order_id");
  const gatewayPaymentId = getSingleField(form, "payment_id");
  const amountValue = getSingleField(form, "payhere_amount");
  const currency = getSingleField(form, "payhere_currency");
  const statusCode = getSingleField(form, "status_code");
  const signature = getSingleField(form, "md5sig");
  const paymentIdValue = getSingleField(form, "custom_1");
  const method = getSingleField(form, "method");

  if (method !== null && (method.length > 50 || method.length === 0)) {
    return new NextResponse("Invalid payment method.", { status: 400 });
  }

  if (
    !receivedMerchantId ||
    !orderIdValue ||
    !gatewayPaymentId ||
    !amountValue ||
    !currency ||
    !statusCode ||
    !signature ||
    !paymentIdValue ||
    receivedMerchantId !== merchantId ||
    !/^[1-9]\d*$/.test(orderIdValue) ||
    !/^[\da-zA-Z_-]{1,100}$/.test(gatewayPaymentId) ||
    !/^[1-9]\d*$/.test(paymentIdValue) ||
    !["2", "0", "-1", "-2", "-3"].includes(statusCode) ||
    currency !== "LKR" ||
    !verifyPayHereNotificationHash(
      receivedMerchantId,
      orderIdValue,
      amountValue,
      currency,
      statusCode,
      merchantSecret,
      signature
    )
  ) {
    return new NextResponse("Invalid payment notification.", { status: 400 });
  }

  const receivedAmount = parseAmountToCents(amountValue);
  if (!receivedAmount) {
    return new NextResponse("Invalid payment amount.", { status: 400 });
  }

  const orderId = Number(orderIdValue);
  const paymentId = Number(paymentIdValue);
  if (
    !Number.isSafeInteger(orderId) ||
    !Number.isSafeInteger(paymentId)
  ) {
    return new NextResponse("Invalid payment reference.", { status: 400 });
  }

  const connection = await pool.getConnection();
  let transactionStarted = false;

  try {
    await connection.beginTransaction();
    transactionStarted = true;

    const [orders] = await connection.execute<NotificationOrderRow[]>(
      `SELECT order_id, total_amount
       FROM orders
       WHERE order_id = ?
       FOR UPDATE`,
      [orderId]
    );
    if (orders.length !== 1) {
      await connection.rollback();
      transactionStarted = false;
      return new NextResponse("Payment reference not found.", { status: 404 });
    }
    const [payments] = await connection.execute<NotificationPaymentRow[]>(
      `SELECT payment_id, amount, currency, payment_status, transaction_id
       FROM payments
       WHERE payment_id = ? AND order_id = ?
       FOR UPDATE`,
      [paymentId, orderId]
    );

    if (payments.length !== 1) {
      await connection.rollback();
      transactionStarted = false;
      return new NextResponse("Payment reference not found.", { status: 404 });
    }

    const orderAmount = parseAmountToCents(orders[0].total_amount);
    const paymentAmount = parseAmountToCents(payments[0].amount);
    const payment = payments[0];

    if (
      !orderAmount ||
      !paymentAmount ||
      orderAmount.cents !== receivedAmount.cents ||
      paymentAmount.cents !== receivedAmount.cents ||
      payment.currency !== currency
    ) {
      await connection.rollback();
      transactionStarted = false;
      return new NextResponse("Payment details do not match the order.", {
        status: 400,
      });
    }

    if (
      payment.transaction_id &&
      payment.transaction_id !== gatewayPaymentId
    ) {
      await connection.rollback();
      transactionStarted = false;
      return new NextResponse("Payment transaction was already recorded.", {
        status: 409,
      });
    }

    const nextPaymentStatus: Record<string, string> = {
      "2": "paid",
      "0": "pending",
      "-1": "canceled",
      "-2": "failed",
      "-3": "chargeback",
    };
    const incomingStatus = nextPaymentStatus[statusCode];
    let paymentStatus = payment.payment_status || "pending";

    if (paymentStatus !== "chargeback") {
      if (incomingStatus === "chargeback") {
        paymentStatus = "chargeback";
      } else if (paymentStatus !== "paid" || incomingStatus === "paid") {
        paymentStatus = incomingStatus;
      }
    }

    await connection.execute<ResultSetHeader>(
      `UPDATE payments
       SET payment_status = ?, transaction_id = ?, payment_method = ?
       WHERE payment_id = ?`,
      [paymentStatus, gatewayPaymentId, method || null, paymentId]
    );

    const [counts] = await connection.execute<PaymentCountsRow[]>(
      `SELECT
         SUM(payment_status = 'paid') AS paid_count,
         SUM(payment_status = 'pending') AS pending_count,
         SUM(payment_status = 'chargeback') AS chargeback_count,
         SUBSTRING_INDEX(
           GROUP_CONCAT(payment_status ORDER BY payment_id DESC),
           ',',
           1
         ) AS latest_status
       FROM payments
       WHERE order_id = ? AND payment_gateway = 'PayHere'`,
      [orderId]
    );

    const paymentCounts = counts[0];
    const orderStatus =
      Number(paymentCounts.paid_count) > 0
        ? "paid"
        : Number(paymentCounts.chargeback_count) > 0
          ? "chargeback"
          : Number(paymentCounts.pending_count) > 0
            ? "pending"
            : paymentCounts.latest_status || paymentStatus;

    await connection.execute<ResultSetHeader>(
      `UPDATE orders
       SET payment_status = ?
       WHERE order_id = ?`,
      [orderStatus, orderId]
    );

    await connection.commit();
    transactionStarted = false;

    return new NextResponse("0", {
      status: 200,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  } catch (error) {
    if (transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("PayHere notification rollback error:", rollbackError);
      }
    }
    console.error("PayHere notification processing error:", error);
    return new NextResponse("Unable to process payment notification.", {
      status: 500,
    });
  } finally {
    connection.release();
  }
}
