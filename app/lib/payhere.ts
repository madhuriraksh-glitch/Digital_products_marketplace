import { createHash, timingSafeEqual } from "node:crypto";

export const PAYHERE_SANDBOX_CHECKOUT_URL =
  "https://sandbox.payhere.lk/pay/checkout";

export function parseAmountToCents(value: string | number) {
  const amount = String(value).trim();
  const match = amount.match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) return null;

  const whole = Number(match[1]);
  const fraction = Number((match[2] || "").padEnd(2, "0"));
  const cents = whole * 100 + fraction;

  if (!Number.isSafeInteger(cents)) return null;

  return {
    cents,
    formatted: `${whole}.${String(fraction).padStart(2, "0")}`,
  };
}

function md5(value: string) {
  return createHash("md5").update(value, "utf8").digest("hex").toUpperCase();
}

export function createPayHereCheckoutHash(
  merchantId: string,
  orderId: string,
  amount: string,
  currency: string,
  merchantSecret: string
) {
  const hashedSecret = md5(merchantSecret);
  return md5(
    `${merchantId}${orderId}${amount}${currency}${hashedSecret}`
  );
}

export function verifyPayHereNotificationHash(
  merchantId: string,
  orderId: string,
  amount: string,
  currency: string,
  statusCode: string,
  merchantSecret: string,
  receivedHash: string
) {
  if (!/^[\da-f]{32}$/i.test(receivedHash)) return false;

  const expectedHash = md5(
    `${merchantId}${orderId}${amount}${currency}${statusCode}${md5(
      merchantSecret
    )}`
  );
  const expected = Buffer.from(expectedHash, "ascii");
  const received = Buffer.from(receivedHash.toUpperCase(), "ascii");

  return (
    expected.length === received.length &&
    timingSafeEqual(expected, received)
  );
}
