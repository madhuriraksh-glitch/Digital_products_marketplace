"use client";

import { useEffect, useState, FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import supabase from "@/app/lib/supabase";

type Product = {
  product_id: number;
  product_name: string;
  description: string;
  price: number;
  image: string | null;
  category_id: number;
};

type Category = {
  category_id: number;
  category_name: string;
};

export default function CreatorDashboardPage() {
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [digitalFile, setDigitalFile] = useState<File | null>(null);

  const [form, setForm] = useState({
    product_name: "",
    description: "",
    price: "",
    image: "",
    category_id: "",
  });

  async function loadDashboard() {
    setLoading(true);
    setError("");

    try {
      const [productResponse, categoryResponse] = await Promise.all([
        fetch("/api/creator/products", { credentials: "include" }),
        fetch("/api/categories"),
      ]);

      const productData = await productResponse.json();
      const categoryData = await categoryResponse.json();

      if (!productResponse.ok) {
        throw new Error(productData.message || "Unable to load products.");
      }

      setProducts(productData.products || []);

      if (categoryResponse.ok) {
        setCategories(categoryData.categories || []);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Something went wrong."
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleLogout() {
    if (loggingOut) return;

    setLoggingOut(true);
    setError("");

    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include",
      });
      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Could not log out.");
      }

      router.replace("/");
    } catch (logoutError) {
      setError(
        logoutError instanceof Error
          ? logoutError.message
          : "Could not log out."
      );
      setLoggingOut(false);
    }
  }

  useEffect(() => {
    void (async () => {
      await loadDashboard();
    })();
  }, []);

  function resetForm() {
    setEditingId(null);
    setDigitalFile(null);

    setForm({
      product_name: "",
      description: "",
      price: "",
      image: "",
      category_id: "",
    });
  }

  async function uploadDigitalFile(productId: number) {
    if (!digitalFile) return;

    const signedResponse = await fetch("/api/creator/upload-url", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        product_id: productId,
        file_name: digitalFile.name,
        file_type: digitalFile.type,
        file_size: digitalFile.size,
      }),
    });

    const signedData = await signedResponse.json();
    if (!signedResponse.ok || !signedData.success) {
      throw new Error(signedData.message || "Could not prepare digital file upload.");
    }

    const { error: uploadError } = await supabase.storage
      .from(signedData.bucket)
      .uploadToSignedUrl(signedData.path, signedData.token, digitalFile, {
        contentType: digitalFile.type,
        upsert: false,
      });

    if (uploadError) {
      throw new Error(uploadError.message);
    }

    const metadataResponse = await fetch("/api/creator/upload", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        product_id: productId,
        file_name: digitalFile.name,
        file_path: signedData.path,
        file_type: digitalFile.type,
        file_size: digitalFile.size,
      }),
    });

    const metadataData = await metadataResponse.json();
    if (!metadataResponse.ok || !metadataData.success) {
      await supabase.storage.from(signedData.bucket).remove([signedData.path]);
      throw new Error(metadataData.error || metadataData.message || "Could not save file metadata.");
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setMessage("");
    setError("");

    const price = Number(form.price);
    const categoryId = Number(form.category_id);

    if (!Number.isFinite(price) || price <= 0) {
      setError("Please enter a valid price.");
      return;
    }

    if (!Number.isInteger(categoryId) || categoryId <= 0) {
      setError("Please select a category.");
      return;
    }

    if (digitalFile) {
      const allowedTypes = [
        "application/pdf",
        "image/jpeg",
        "image/png",
        "image/webp",
        "video/mp4",
      ];

      if (!allowedTypes.includes(digitalFile.type)) {
        setError("Only PDF, JPG, PNG, WEBP and MP4 files are allowed.");
        return;
      }

      if (digitalFile.size > 50 * 1024 * 1024 || digitalFile.size === 0) {
        setError("File size must be between 1 byte and 50 MB.");
        return;
      }
    }

    setSaving(true);

    const body = {
      product_id: editingId,
      product_name: form.product_name.trim(),
      description: form.description.trim(),
      price,
      image: form.image.trim(),
      category_id: categoryId,
    };

    let savedProductId = editingId;

    try {
      const response = await fetch("/api/creator/products", {
        method: editingId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Product operation failed.");
      }

      if (!editingId) {
        savedProductId = Number(data.product_id);
      }

      if (!savedProductId) {
        throw new Error("Product ID was not returned by the server.");
      }

      if (digitalFile) {
        setUploading(true);
        await uploadDigitalFile(savedProductId);
      }

      setMessage(
        digitalFile
          ? "Product saved and digital file uploaded successfully."
          : data.message || "Product saved successfully."
      );

      resetForm();
      await loadDashboard();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Something went wrong."
      );

      if (savedProductId && !editingId) {
        setMessage(
          "Product was saved, but the digital file upload may have failed. You can edit the product and try uploading again."
        );
      }
    } finally {
      setSaving(false);
      setUploading(false);
    }
  }

  function startEdit(product: Product) {
    setEditingId(product.product_id);
    setDigitalFile(null);

    setForm({
      product_name: product.product_name,
      description: product.description,
      price: String(product.price),
      image: product.image || "",
      category_id: String(product.category_id),
    });

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function deleteProduct(productId: number) {
    const confirmed = window.confirm(
      "Are you sure you want to delete this product?"
    );

    if (!confirmed) return;

    setMessage("");
    setError("");

    try {
      const response = await fetch(
        `/api/creator/products?product_id=${productId}`,
        {
          method: "DELETE",
          credentials: "include",
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Could not delete product.");
      }

      setMessage(data.message || "Product deleted successfully.");
      await loadDashboard();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Something went wrong."
      );
    }
  }

  return (
    <main className="min-h-screen bg-[#faf6ef] text-[#38201f]">
      <header className="bg-[#4b171d] px-6 py-5 text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">Master Market</h1>
            <p className="text-sm text-[#e8d4bd]">
              Creator Dashboard
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <Link
              href="/"
              className="rounded-lg border border-[#d8b66b] px-4 py-2 text-sm hover:bg-[#6a292e]"
            >
              Back to Home
            </Link>
            <button
              type="button"
              onClick={() => void handleLogout()}
              disabled={loggingOut}
              className="rounded-lg border border-[#d8b66b] px-4 py-2 text-sm hover:bg-[#6a292e] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loggingOut ? "Logging out..." : "Log out"}
            </button>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-5 py-8">
        <h2 className="text-3xl font-bold">Manage Your Products</h2>

        <p className="mt-2 text-[#806b62]">
          Add, update and manage your digital products.
        </p>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-[#eadcc9] bg-white p-5">
            <p className="text-sm text-[#806b62]">Total Products</p>
            <p className="mt-2 text-3xl font-bold">
              {products.length}
            </p>
          </div>

          <div className="rounded-xl border border-[#eadcc9] bg-white p-5">
            <p className="text-sm text-[#806b62]">Creator Account</p>
            <p className="mt-2 text-lg font-semibold">Active</p>
          </div>

          <div className="rounded-xl border border-[#eadcc9] bg-white p-5">
            <p className="text-sm text-[#806b62]">
              Product Management
            </p>
            <p className="mt-2 text-lg font-semibold">Enabled</p>
          </div>
        </div>

        <div className="mt-8 rounded-2xl border border-[#eadcc9] bg-white p-6">
          <h3 className="mb-5 text-xl font-bold">
            {editingId ? "Edit Product" : "Add New Product"}
          </h3>

          <form
            onSubmit={handleSubmit}
            className="grid gap-4 sm:grid-cols-2"
          >
            <div>
              <label className="mb-1 block text-sm font-medium">
                Product Name
              </label>

              <input
                required
                value={form.product_name}
                onChange={(e) =>
                  setForm({ ...form, product_name: e.target.value })
                }
                className="w-full rounded-lg border border-[#ddcdb9] p-3 outline-none focus:border-[#8c4245]"
                placeholder="Enter product name"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">
                Price (LKR)
              </label>

              <input
                required
                type="number"
                min="0.01"
                step="0.01"
                value={form.price}
                onChange={(e) =>
                  setForm({ ...form, price: e.target.value })
                }
                className="w-full rounded-lg border border-[#ddcdb9] p-3 outline-none focus:border-[#8c4245]"
                placeholder="Enter price"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-sm font-medium">
                Description
              </label>

              <textarea
                required
                rows={3}
                value={form.description}
                onChange={(e) =>
                  setForm({ ...form, description: e.target.value })
                }
                className="w-full rounded-lg border border-[#ddcdb9] p-3 outline-none focus:border-[#8c4245]"
                placeholder="Describe your product"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">
                Category
              </label>

              <select
                required
                value={form.category_id}
                onChange={(e) =>
                  setForm({ ...form, category_id: e.target.value })
                }
                className="w-full rounded-lg border border-[#ddcdb9] bg-white p-3"
              >
                <option value="">Select category</option>

                {categories.map((category) => (
                  <option
                    key={category.category_id}
                    value={category.category_id}
                  >
                    {category.category_name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">
                Product Image URL
              </label>

              <input
                value={form.image}
                onChange={(e) =>
                  setForm({ ...form, image: e.target.value })
                }
                className="w-full rounded-lg border border-[#ddcdb9] p-3 outline-none focus:border-[#8c4245]"
                placeholder="Enter image URL"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-2 block text-sm font-medium">
                Digital Product File
              </label>

              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.webp,.mp4"
                onChange={(e) =>
                  setDigitalFile(e.target.files?.[0] || null)
                }
                className="w-full rounded-lg border border-[#ddcdb9] bg-white p-3"
              />

              <p className="mt-2 text-xs text-[#806b62]">
                Supported: PDF, JPG, PNG, WEBP, MP4. Maximum size: 50 MB.
              </p>

              {digitalFile && (
                <p className="mt-2 text-sm text-[#762b32]">
                  Selected: {digitalFile.name}
                </p>
              )}

              {editingId && (
                <p className="mt-1 text-xs text-[#806b62]">
                  Select a new file only if you want to upload an additional file.
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-3 sm:col-span-2">
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-[#681f27] px-6 py-3 font-semibold text-white hover:bg-[#842f38] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {uploading
                  ? "Uploading File..."
                  : saving
                    ? "Saving..."
                    : editingId
                      ? "Update Product"
                      : "Add Product"}
              </button>

              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="rounded-lg border border-[#ddcdb9] px-6 py-3"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        </div>

        {message && (
          <p className="mt-5 rounded-lg bg-green-100 p-3 text-green-800">
            {message}
          </p>
        )}

        {error && (
          <p className="mt-5 rounded-lg bg-red-100 p-3 text-red-800">
            {error}
          </p>
        )}

        <div className="mt-9">
          <h3 className="mb-5 text-2xl font-bold">My Products</h3>

          {loading ? (
            <p>Loading products...</p>
          ) : products.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#cdbba5] bg-white p-10 text-center">
              <p className="text-lg font-semibold">No products yet</p>

              <p className="mt-2 text-sm text-[#806b62]">
                Add your first digital product using the form above.
              </p>
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {products.map((product) => (
                <article
                  key={product.product_id}
                  className="overflow-hidden rounded-xl border border-[#eadcc9] bg-white"
                >
                  {product.image ? (
                    <img
                      src={product.image}
                      alt={product.product_name}
                      className="h-44 w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-44 items-center justify-center bg-[#f1e7d9] text-4xl">
                      📦
                    </div>
                  )}

                  <div className="p-5">
                    <h4 className="text-lg font-bold">
                      {product.product_name}
                    </h4>

                    <p className="mt-2 line-clamp-3 text-sm text-[#806b62]">
                      {product.description}
                    </p>

                    <p className="mt-3 font-bold text-[#762b32]">
                      LKR {Number(product.price).toFixed(2)}
                    </p>

                    <div className="mt-4 flex gap-3">
                      <button
                        type="button"
                        onClick={() => startEdit(product)}
                        className="flex-1 rounded-lg bg-[#eee2d1] px-3 py-2 text-sm font-semibold"
                      >
                        Edit
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          deleteProduct(product.product_id)
                        }
                        className="flex-1 rounded-lg bg-red-100 px-3 py-2 text-sm font-semibold text-red-700"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}