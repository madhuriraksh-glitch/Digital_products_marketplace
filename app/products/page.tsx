"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

interface Product {
  product_id: number;
  product_name: string;
  description: string | null;
  price: number;
  image: string | null;
  category_name: string | null;
}

export default function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    async function loadProducts() {
      try {
        const response = await fetch("/api/products");
        const data = await response.json();

        if (!response.ok || !data.success) {
          throw new Error(data.message || "Could not load products.");
        }

        setProducts(data.products || []);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Something went wrong."
        );
      } finally {
        setLoading(false);
      }
    }

    loadProducts();
  }, []);

  const filteredProducts = products.filter((product) => {
    const searchText = search.toLowerCase();

    return (
      product.product_name.toLowerCase().includes(searchText) ||
      (product.description || "").toLowerCase().includes(searchText) ||
      (product.category_name || "").toLowerCase().includes(searchText)
    );
  });

  return (
    <main className="min-h-screen bg-[#fffaf5] text-[#32151d]">

      {/* Navigation */}
      <nav className="bg-[#651b32] text-white px-6 py-5">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row justify-between items-center gap-4">

          <Link href="/" className="text-2xl font-bold tracking-wide">
            Master Market
          </Link>

          <div className="flex gap-6 text-sm font-medium">
            <Link href="/" className="hover:text-[#e8c58c] transition">
              Home
            </Link>

            <Link href="/products" className="text-[#e8c58c]">
              Products
            </Link>

            <Link href="/login" className="hover:text-[#e8c58c] transition">
              Login
            </Link>
          </div>

        </div>
      </nav>

      {/* Hero Section */}
      <section className="bg-[#651b32] text-white px-6 py-16 text-center">

        <h1 className="text-4xl md:text-5xl font-bold mb-4">
          Explore Digital Products
        </h1>

        <p className="text-[#f3dfe4] max-w-2xl mx-auto">
          Discover useful digital products created by talented creators.
        </p>

      </section>

      {/* Products Section */}
      <section className="max-w-7xl mx-auto px-6 py-12">

        {/* Heading and Search */}
        <div className="flex flex-col md:flex-row justify-between gap-5 mb-10">

          <div>
            <h2 className="text-3xl font-bold">
              Our Products
            </h2>

            <p className="text-gray-600 mt-2">
              Discover and explore digital products.
            </p>
          </div>

          <input
            type="text"
            placeholder="Search products..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="border border-[#d8c2c7] rounded-lg px-4 py-3 w-full md:w-80 outline-none focus:border-[#651b32]"
          />

        </div>

        {/* Loading */}
        {loading && (
          <p className="text-center py-16 text-gray-600">
            Loading products...
          </p>
        )}

        {/* Error */}
        {!loading && error && (
          <div className="bg-red-100 text-red-700 p-5 rounded-lg">
            {error}
          </div>
        )}

        {/* No Products */}
        {!loading && !error && filteredProducts.length === 0 && (
          <div className="text-center py-20">

            <h3 className="text-2xl font-semibold mb-3">
              No Products Found
            </h3>

            <p className="text-gray-600">
              Products uploaded by creators will appear here.
            </p>

          </div>
        )}

        {/* Product Cards */}
        {!loading && !error && filteredProducts.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-7">

            {filteredProducts.map((product) => (
              <div
                key={product.product_id}
                className="bg-white rounded-xl overflow-hidden border border-[#eadde0] hover:shadow-lg transition-shadow"
              >

                {/* Product Image */}
                <div className="h-56 bg-[#f1e7e8] flex items-center justify-center overflow-hidden">

                  {product.image ? (
                    <img
                      src={product.image}
                      alt={product.product_name}
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        e.currentTarget.style.display = "none";
                      }}
                    />
                  ) : (
                    <span className="text-[#8b6470]">
                      No Product Image
                    </span>
                  )}

                </div>

                {/* Product Information */}
                <div className="p-5">

                  <p className="text-xs text-[#9a6575] mb-2">
                    {product.category_name || "Uncategorized"}
                  </p>

                  <h3 className="text-lg font-bold mb-2">
                    {product.product_name}
                  </h3>

                  <p className="text-sm text-gray-600 line-clamp-3 mb-4">
                    {product.description || "No description available."}
                  </p>

                  {/* Price and Button */}
                  <div className="flex justify-between items-center gap-3">

                    <span className="text-xl font-bold text-[#651b32]">
                      LKR {Number(product.price).toLocaleString("en-LK")}
                    </span>

                    <Link
                      href={`/products/${product.product_id}`}
                      className="bg-[#651b32] text-white px-4 py-2 rounded-lg text-sm hover:bg-[#842744] transition"
                    >
                      View Details
                    </Link>

                  </div>

                </div>

              </div>
            ))}

          </div>
        )}

      </section>

      {/* Footer */}
      <footer className="bg-[#651b32] text-white text-center py-6 mt-12">

        <p className="text-sm">
          © {new Date().getFullYear()} Master Market. All rights reserved.
        </p>

      </footer>

    </main>
  );
}