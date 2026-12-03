"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type Stats = {
  users: number;
  creators: number;
  products: number;
  orders: number;
};

type Payment = {
  payment_id: number;
  order_id: number;
  payment_gateway: string;
  payment_method: string | null;
  amount: number;
  currency: string;
  payment_status: string;
  transaction_id: string | null;
  created_at: string | null;
};

type Order = {
  order_id: number;
  user_id: number;
  name: string;
  email: string;
  total_amount: number;
  payment_status: string;
  order_date: string | null;
};

export default function AdminDashboard() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadInitialDashboard() {
      try {
        const response = await fetch("/api/admin", {
          credentials: "include",
          cache: "no-store",
        });
        const data = await response.json();
        if (!response.ok || !data.success) {
          throw new Error(data.message || "Unable to load dashboard.");
        }
        setStats(data.stats);
        setPayments(data.payments || []);
        setOrders(data.orders || []);
      } catch (loadError) {
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Unable to load dashboard."
        );
      } finally {
        setLoading(false);
      }
    }

    void loadInitialDashboard();
  }, []);

  return (
    <main className="min-h-screen bg-[#faf6ef] px-5 py-8 text-[#38201f]">
      <div className="mx-auto max-w-6xl">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-[#9c5261]">
              Administration
            </p>
            <h1 className="mt-2 text-3xl font-bold">Admin Dashboard</h1>
          </div>
          <Link href="/" className="rounded-lg border border-[#cdbba5] px-4 py-2">
            Home
          </Link>
        </div>

        {error && (
          <p className="mt-6 rounded-lg bg-red-100 p-4 text-red-700">{error}</p>
        )}
        {loading ? (
          <p className="mt-8">Loading dashboard...</p>
        ) : (
          <>
            {stats && (
              <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  ["Users", stats.users],
                  ["Creators", stats.creators],
                  ["Products", stats.products],
                  ["Orders", stats.orders],
                ].map(([label, value]) => (
                  <div
                    key={String(label)}
                    className="rounded-xl border border-[#eadcc9] bg-white p-5"
                  >
                    <p className="text-sm text-[#806b62]">{label}</p>
                    <p className="mt-2 text-3xl font-bold">{value}</p>
                  </div>
                ))}
              </div>
            )}

            <section className="mt-8 rounded-xl border border-[#eadcc9] bg-white p-5">
              <h2 className="text-xl font-bold">Orders</h2>
              {orders.length === 0 ? (
                <p className="mt-5 text-[#806b62]">No orders recorded.</p>
              ) : (
                <div className="mt-5 space-y-3">
                  {orders.map((order) => (
                    <article
                      key={order.order_id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#eadcc9] p-4"
                    >
                      <div>
                        <p className="font-bold">
                          Order #{order.order_id} · {order.name}
                        </p>
                        <p className="text-sm text-[#806b62]">
                          {order.email} · LKR {Number(order.total_amount).toFixed(2)}
                        </p>
                      </div>
                      <span className="rounded-full bg-[#f1e7e8] px-3 py-1 text-sm capitalize">
                        {order.payment_status}
                      </span>
                    </article>
                  ))}
                </div>
              )}
            </section>

            <section className="mt-8 rounded-xl border border-[#eadcc9] bg-white p-5">
              <h2 className="text-xl font-bold">Payments</h2>
              {payments.length === 0 ? (
                <p className="mt-5 text-[#806b62]">No payments recorded.</p>
              ) : (
                <div className="mt-5 space-y-3">
                  {payments.map((payment) => (
                    <article
                      key={payment.payment_id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#eadcc9] p-4"
                    >
                      <div>
                        <p className="font-bold">
                          Payment #{payment.payment_id}
                        </p>
                        <p className="text-sm text-[#806b62]">
                          Order #{payment.order_id} · {payment.payment_gateway} ·{" "}
                          {payment.currency} {Number(payment.amount).toFixed(2)}
                          {payment.payment_method ? ` · ${payment.payment_method}` : ""}
                        </p>
                        {payment.transaction_id && (
                          <p className="mt-1 break-all text-xs text-[#806b62]">
                            Transaction: {payment.transaction_id}
                          </p>
                        )}
                        {payment.created_at && (
                          <p className="mt-1 text-xs text-[#806b62]">
                            {new Date(payment.created_at).toLocaleString()}
                          </p>
                        )}
                      </div>
                      <span className="rounded-full bg-[#f1e7e8] px-3 py-1 text-sm capitalize">
                        {payment.payment_status}
                      </span>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}
