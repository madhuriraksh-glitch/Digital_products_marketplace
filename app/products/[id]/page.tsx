"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";

type Product = {
  product_id: number;
  product_name: string;
  description: string | null;
  price: number;
  image: string | null;
  category_name: string | null;
};

function ProductDetailsContent() {
  const params = useParams<{ id: string }>();
  const [product, setProduct] = useState<Product | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadProduct() {
      try {
        const response = await fetch("/api/products");
        const data = await response.json();
        if (!response.ok || !data.success) {
          throw new Error(data.message || "Could not load the product.");
        }

        const found = (data.products as Product[]).find(
          (item) => item.product_id === Number(params.id)
        );
        if (!found) throw new Error("Product not found.");
        setProduct(found);
      } catch (loadError) {
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Could not load the product."
        );
      } finally {
        setLoading(false);
      }
    }

    loadProduct();
  }, [params.id]);

  return (
    <main className="min-h-screen bg-[#fffaf5] px-5 py-10 text-[#32151d]">
      <div className="mx-auto max-w-5xl">
        <Link href="/products" className="text-sm font-bold text-[#651b32]">
          ← Back to products
        </Link>

        {loading && <p className="mt-10">Loading product...</p>}
        {error && (
          <p className="mt-10 rounded-lg bg-red-100 p-4 text-red-700">
            {error}
          </p>
        )}

        {product && (
          <section className="mt-8 grid overflow-hidden rounded-2xl border border-[#eadde0] bg-white md:grid-cols-2">
            <div className="min-h-80 bg-[#f1e7e8]">
              {product.image ? (
                <img
                  src={product.image}
                  alt={product.product_name}
                  className="h-full min-h-80 w-full object-cover"
                />
              ) : (
                <div className="flex h-full min-h-80 items-center justify-center">
                  No Product Image
                </div>
              )}
            </div>

            <div className="p-7 md:p-10">
              <p className="text-xs font-bold uppercase tracking-widest text-[#9a6575]">
                {product.category_name || "Uncategorized"}
              </p>
              <h1 className="mt-3 text-3xl font-bold">
                {product.product_name}
              </h1>
              <p className="mt-5 leading-7 text-gray-600">
                {product.description || "No description available."}
              </p>
              <p className="mt-7 text-3xl font-bold text-[#651b32]">
                LKR {Number(product.price).toLocaleString("en-LK")}
              </p>
              <Link
                href="/"
                className="mt-8 inline-block rounded-lg bg-[#651b32] px-6 py-3 font-bold text-white"
              >
                Add from Home
              </Link>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}

export default function ProductDetailsPage() {
  return (
    <Suspense fallback={<main className="min-h-screen bg-[#fffaf5] px-5 py-10">Loading product...</main>}>
      <ProductDetailsContent />
    </Suspense>
  );
}
