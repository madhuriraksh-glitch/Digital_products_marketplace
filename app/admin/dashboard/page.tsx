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
  amount: number;
  currency: string;
  payment_status: string;
};

export default function AdminDashboard() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  async function loadDashboard() {
    setLoading(true);
    setError("");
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

  async function updatePayment(paymentId: number, status: string) {
    try {
      const response = await fetch("/api/payments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          payment_id: paymentId,
          payment_status: status,
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.message || "Could not update payment.");
      }
      await loadDashboard();
    } catch (updateError) {
      setError(
        updateError instanceof Error
          ? updateError.message
          : "Could not update payment."
      );
    }
  }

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
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="rounded-full bg-[#f1e7e8] px-3 py-1 text-sm capitalize">
                          {payment.payment_status}
                        </span>
                        {payment.payment_status === "pending" && (
                          <button
                            type="button"
                            onClick={() =>
                              updatePayment(payment.payment_id, "paid")
                            }
                            className="rounded-lg bg-green-700 px-3 py-2 text-sm font-bold text-white"
                          >
                            Mark Paid
                          </button>
                        )}
                      </div>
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
