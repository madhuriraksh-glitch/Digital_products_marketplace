"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type Order = {
  order_id: number;
  total_amount: number | string;
  payment_status: string;
  order_date: string | null;
};

export default function OrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function loadOrders() {
      try {
        const response = await fetch("/api/orders", {
          credentials: "include",
          cache: "no-store",
        });
        const data = await response.json();
        if (!response.ok || !data.success) {
          throw new Error(data.message || "Could not load order history.");
        }
        setOrders(data.orders || []);
      } catch (loadError) {
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Could not load order history."
        );
      } finally {
        setLoading(false);
      }
    }

    loadOrders();
  }, []);

  return (
    <main className="min-h-screen bg-[#fffaf5] px-5 py-10 text-[#32151d]">
      <div className="mx-auto max-w-4xl">
        <div className="flex items-center justify-between">
          <h1 className="text-3xl font-bold">Order History</h1>
          <Link href="/" className="font-bold text-[#651b32]">
            Home
          </Link>
        </div>

        {loading && <p className="mt-8">Loading orders...</p>}
        {error && (
          <p className="mt-8 rounded-lg bg-red-100 p-4 text-red-700">
            {error}
          </p>
        )}

        {!loading && !error && orders.length === 0 && (
          <p className="mt-8 rounded-xl border border-[#eadde0] bg-white p-8 text-center">
            You have no orders yet.
          </p>
        )}

        <div className="mt-8 space-y-4">
          {orders.map((order) => (
            <article
              key={order.order_id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#eadde0] bg-white p-5"
            >
              <div>
                <p className="font-bold">Order #{order.order_id}</p>
                <p className="mt-1 text-sm text-gray-600">
                  LKR {Number(order.total_amount).toLocaleString("en-LK", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </p>
                {order.order_date && (
                  <p className="mt-1 text-xs text-gray-500">
                    {new Date(order.order_date).toLocaleString()}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-3">
                <span className="rounded-full bg-[#f1e7e8] px-4 py-2 text-sm font-bold capitalize text-[#651b32]">
                  {order.payment_status}
                </span>
                <Link
                  href={`/orders/${order.order_id}`}
                  className="rounded-full bg-[#651b32] px-4 py-2 text-sm font-bold text-white"
                >
                  Details
                </Link>
              </div>
            </article>
          ))}
        </div>
      </div>
    </main>
  );
}
