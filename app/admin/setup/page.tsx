"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export default function AdminSetupPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    const form = event.currentTarget;
    const formData = new FormData(form);
    setError("");
    setIsSubmitting(true);

    try {
      const response = await fetch("/api/admin/bootstrap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: formData.get("name"),
          email: formData.get("email"),
          password: formData.get("password"),
          bootstrapSecret: formData.get("bootstrapSecret"),
        }),
      });
      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Unable to create the admin account.");
      }

      form.reset();
      router.replace("/admin/dashboard");
    } catch (setupError) {
      setError(
        setupError instanceof Error
          ? setupError.message
          : "Unable to create the admin account."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#faf6ef] px-5 py-10 text-[#38201f]">
      <section className="w-full max-w-md rounded-2xl border border-[#eadcc9] bg-white p-8 shadow-sm">
        <p className="text-xs font-bold uppercase tracking-widest text-[#9c5261]">
          One-time setup
        </p>
        <h1 className="mt-2 text-3xl font-bold">Create first admin</h1>
        <p className="mt-2 text-sm text-[#806b62]">
          This works only before an admin exists and requires the server-side setup secret.
        </p>

        {error && (
          <p role="alert" className="mt-5 rounded-lg bg-red-100 p-3 text-sm text-red-700">
            {error}
          </p>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <label className="block text-sm font-semibold">
            Name
            <input
              type="text"
              name="name"
              autoComplete="name"
              required
              maxLength={100}
              className="mt-2 w-full rounded-lg border border-[#cdbba5] px-4 py-3 outline-none focus:border-[#76263d]"
            />
          </label>
          <label className="block text-sm font-semibold">
            Admin email
            <input
              type="email"
              name="email"
              autoComplete="email"
              required
              maxLength={254}
              className="mt-2 w-full rounded-lg border border-[#cdbba5] px-4 py-3 outline-none focus:border-[#76263d]"
            />
          </label>
          <label className="block text-sm font-semibold">
            Admin password
            <input
              type="password"
              name="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={72}
              required
              className="mt-2 w-full rounded-lg border border-[#cdbba5] px-4 py-3 outline-none focus:border-[#76263d]"
            />
          </label>
          <label className="block text-sm font-semibold">
            Server setup secret
            <input
              type="password"
              name="bootstrapSecret"
              autoComplete="off"
              required
              className="mt-2 w-full rounded-lg border border-[#cdbba5] px-4 py-3 outline-none focus:border-[#76263d]"
            />
          </label>
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-lg bg-[#76263d] px-4 py-3 font-bold text-white disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? "Creating account..." : "Create admin account"}
          </button>
        </form>

        <Link href="/admin/login" className="mt-6 inline-block text-sm font-semibold text-[#76263d]">
          Back to admin login
        </Link>
      </section>
    </main>
  );
}
