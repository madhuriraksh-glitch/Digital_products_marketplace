"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { submitPayHereCheckout } from "@/app/lib/submitPayHereCheckout";

type OrderItem = {
  order_item_id: number;
  product_id: number;
  product_name: string;
  quantity: number;
  price: string | number;
};

type Payment = {
  payment_id: number;
  payment_gateway: string;
  payment_method: string | null;
  amount: string | number;
  currency: string;
  payment_status: string;
  transaction_id: string | null;
  created_at: string | null;
};

type DownloadFile = {
  file_id: number;
  file_name: string;
  product_id: number;
};

type OrderDetails = {
  order_id: number;
  total_amount: string | number;
  payment_status: string;
  order_date: string | null;
};

function formatAmount(amount: string | number, currency = "LKR") {
  return `${currency} ${Number(amount).toLocaleString("en-LK", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function OrderDetailsContent() {
  const params = useParams<{ orderId: string }>();
  const orderId = params.orderId;
  const [order, setOrder] = useState<OrderDetails | null>(null);
  const [items, setItems] = useState<OrderItem[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [files, setFiles] = useState<DownloadFile[]>([]);
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [downloadingFile, setDownloadingFile] = useState<number | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    fetch(`/api/orders?order_id=${encodeURIComponent(orderId)}`, {
      credentials: "include",
      cache: "no-store",
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok || !data.success) {
          throw new Error(data.message || "Unable to load order details.");
        }
        return data;
      })
      .then((data) => {
        if (!active) return;
        setOrder(data.order);
        setItems(data.items || []);
        setPayments(data.payments || []);
        setFiles(data.files || []);
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Unable to load order details."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [orderId]);

  async function startPayment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    setSubmitting(true);
    setError("");

    try {
      const response = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ order_id: Number(orderId), phone, address, city }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.message || "Unable to start PayHere checkout.");
      }

      submitPayHereCheckout(data);
    } catch (paymentError) {
      setError(
        paymentError instanceof Error
          ? paymentError.message
          : "Unable to start PayHere checkout."
      );
      setSubmitting(false);
    }
  }

  async function downloadFile(fileId: number) {
    setDownloadingFile(fileId);
    setError("");

    try {
      const response = await fetch(`/api/downloads/${fileId}`, {
        credentials: "include",
        cache: "no-store",
      });
      const data = await response.json();

      if (!response.ok || !data.download_url) {
        throw new Error(data.error || "Download is not available.");
      }

      window.location.assign(data.download_url);
    } catch (downloadError) {
      setError(
        downloadError instanceof Error
          ? downloadError.message
          : "Download could not be completed."
      );
      setDownloadingFile(null);
    }
  }

  const canRetry =
    order?.payment_status === "pending" ||
    order?.payment_status === "failed" ||
    order?.payment_status === "canceled";

  return (
    <main className="min-h-screen bg-[#fffaf5] px-5 py-10 text-[#32151d]">
      <div className="mx-auto max-w-4xl">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-[#9c5261]">
              Customer order
            </p>
            <h1 className="mt-2 text-3xl font-bold">
              {order ? `Order #${order.order_id}` : "Order Details"}
            </h1>
          </div>
          <Link href="/orders" className="font-bold text-[#651b32]">
            Order history
          </Link>
        </div>

        {loading && <p className="mt-8">Loading order details...</p>}
        {error && (
          <p role="alert" className="mt-8 rounded-lg bg-red-100 p-4 text-red-700">
            {error}
          </p>
        )}
        {!loading && order && (
          <>
            <section className="mt-8 rounded-xl border border-[#eadde0] bg-white p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-sm text-gray-600">Order total</p>
                  <p className="mt-1 text-2xl font-black">
                    {formatAmount(order.total_amount)}
                  </p>
                  {order.order_date && (
                    <p className="mt-2 text-sm text-gray-600">
                      {new Date(order.order_date).toLocaleString()}
                    </p>
                  )}
                </div>
                <span className="rounded-full bg-[#f1e7e8] px-4 py-2 text-sm font-bold capitalize text-[#651b32]">
                  {order.payment_status}
                </span>
              </div>
            </section>

            <section className="mt-6 rounded-xl border border-[#eadde0] bg-white p-6">
              <h2 className="text-xl font-bold">Items</h2>
              <div className="mt-4 divide-y divide-[#eadde0]">
                {items.map((item) => (
                  <div
                    key={item.order_item_id}
                    className="flex justify-between gap-4 py-3"
                  >
                    <span>
                      {item.product_name} × {item.quantity}
                    </span>
                    <span className="font-semibold">
                      {formatAmount(Number(item.price) * item.quantity)}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            <section className="mt-6 rounded-xl border border-[#eadde0] bg-white p-6">
              <h2 className="text-xl font-bold">Payment history</h2>
              {payments.length === 0 ? (
                <p className="mt-4 text-gray-600">No payment attempts recorded.</p>
              ) : (
                <div className="mt-4 space-y-3">
                  {payments.map((payment) => (
                    <article
                      key={payment.payment_id}
                      className="rounded-lg border border-[#eadde0] p-4"
                    >
                      <div className="flex flex-wrap justify-between gap-3">
                        <div>
                          <p className="font-bold">{payment.payment_gateway}</p>
                          <p className="mt-1 text-sm text-gray-600">
                            {formatAmount(payment.amount, payment.currency)}
                            {payment.payment_method
                              ? ` · ${payment.payment_method}`
                              : ""}
                          </p>
                          {payment.transaction_id && (
                            <p className="mt-1 break-all text-xs text-gray-500">
                              Transaction: {payment.transaction_id}
                            </p>
                          )}
                        </div>
                        <span className="h-fit rounded-full bg-[#f1e7e8] px-3 py-1 text-sm font-bold capitalize text-[#651b32]">
                          {payment.payment_status}
                        </span>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            <section className="mt-6 rounded-xl border border-[#eadde0] bg-white p-6">
              <h2 className="text-xl font-bold">Digital downloads</h2>
              {files.length === 0 ? (
                <p className="mt-4 text-gray-600">
                  No downloadable files are attached to these products.
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  {files.map((file) => (
                    <div
                      key={file.file_id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#eadde0] p-4"
                    >
                      <span className="break-all font-medium">{file.file_name}</span>
                      <button
                        type="button"
                        disabled={
                          order.payment_status !== "paid" ||
                          downloadingFile === file.file_id
                        }
                        onClick={() => downloadFile(file.file_id)}
                        className="rounded-lg bg-[#651b32] px-4 py-2 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {order.payment_status !== "paid"
                          ? "Available after payment"
                          : downloadingFile === file.file_id
                            ? "Preparing..."
                            : "Download"}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {canRetry && (
              <section className="mt-6 rounded-xl border border-[#eadde0] bg-white p-6">
                <h2 className="text-xl font-bold">Pay with PayHere</h2>
                <p className="mt-2 text-sm text-gray-600">
                  Payment is processed in LKR through PayHere Sandbox.
                </p>
                <form onSubmit={startPayment} className="mt-4 grid gap-3">
                  <input
                    type="tel"
                    autoComplete="tel"
                    required
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    placeholder="Phone number"
                    className="rounded-lg border border-[#e6d4ce] p-3"
                  />
                  <input
                    type="text"
                    autoComplete="street-address"
                    maxLength={200}
                    required
                    value={address}
                    onChange={(event) => setAddress(event.target.value)}
                    placeholder="Billing address"
                    className="rounded-lg border border-[#e6d4ce] p-3"
                  />
                  <input
                    type="text"
                    autoComplete="address-level2"
                    maxLength={100}
                    required
                    value={city}
                    onChange={(event) => setCity(event.target.value)}
                    placeholder="City"
                    className="rounded-lg border border-[#e6d4ce] p-3"
                  />
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-lg bg-[#651b32] px-4 py-3 font-bold text-white disabled:opacity-50"
                  >
                    {submitting ? "Connecting to PayHere..." : "Continue to payment"}
                  </button>
                </form>
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}

export default function OrderDetailsPage() {
  return (
    <Suspense fallback={<main className="min-h-screen bg-[#fffaf5] px-5 py-10">Loading order...</main>}>
      <OrderDetailsContent />
    </Suspense>
  );
}
