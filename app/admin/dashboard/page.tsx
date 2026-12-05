"use client";

import { useCallback, useEffect, useState } from "react";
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

type Customer = {
  user_id: number;
  name: string;
  email: string;
};

type ManagedProduct = {
  product_id: number;
  product_name: string;
  description: string | null;
  price: string | number;
  image: string | null;
  category_id: number | null;
  category_name: string | null;
};

type Category = {
  category_id: number;
  category_name: string;
};

type CustomerPage = {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

function formatAdminDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(new Date(value));
}

export default function AdminDashboard() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [managedProducts, setManagedProducts] = useState<ManagedProduct[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [productForm, setProductForm] = useState({
    product_name: "",
    description: "",
    price: "",
    image: "",
    category_id: "",
  });
  const [editingProductId, setEditingProductId] = useState<number | null>(null);
  const [productSearch, setProductSearch] = useState("");
  const [productManagementError, setProductManagementError] = useState("");
  const [productManagementMessage, setProductManagementMessage] = useState("");
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [savingProduct, setSavingProduct] = useState(false);
  const [customerDirectory, setCustomerDirectory] = useState<Customer[]>([]);
  const [customerSearch, setCustomerSearch] = useState("");
  const [customerPage, setCustomerPage] = useState<CustomerPage>({
    page: 1,
    pageSize: 25,
    total: 0,
    totalPages: 0,
  });
  const [customerManagementError, setCustomerManagementError] = useState("");
  const [loadingCustomers, setLoadingCustomers] = useState(true);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const loadManagedProducts = useCallback(async () => {
    try {
      const [productResponse, categoryResponse] = await Promise.all([
        fetch("/api/products", { cache: "no-store" }),
        fetch("/api/categories", { cache: "no-store" }),
      ]);
      const productData = await productResponse.json();
      const categoryData = await categoryResponse.json();

      if (!productResponse.ok || !productData.success) {
        throw new Error(productData.message || "Unable to load products.");
      }
      if (!categoryResponse.ok || !categoryData.success) {
        throw new Error(categoryData.message || "Unable to load categories.");
      }

      setManagedProducts(productData.products || []);
      setCategories(categoryData.categories || []);
      setProductManagementError("");
    } catch (loadError) {
      setProductManagementError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load product management data."
      );
    } finally {
      setLoadingProducts(false);
    }
  }, []);

  const loadCustomerPage = useCallback(async (page: number, search: string) => {
    try {
      const query = new URLSearchParams({
        page: String(page),
        search,
      });
      const response = await fetch(`/api/admin/customers?${query}`, {
        credentials: "include",
        cache: "no-store",
      });
      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Unable to load customers.");
      }

      setCustomerDirectory(data.customers || []);
      setCustomerPage(data.pagination);
      setCustomerManagementError("");
    } catch (loadError) {
      setCustomerManagementError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load customers."
      );
    } finally {
      setLoadingCustomers(false);
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      void loadManagedProducts();
      void loadCustomerPage(1, "");
    });
  }, [loadCustomerPage, loadManagedProducts]);

  function resetProductForm() {
    setEditingProductId(null);
    setProductForm({
      product_name: "",
      description: "",
      price: "",
      image: "",
      category_id: "",
    });
  }

  function editManagedProduct(product: ManagedProduct) {
    setEditingProductId(product.product_id);
    setProductForm({
      product_name: product.product_name,
      description: product.description || "",
      price: String(product.price),
      image: product.image || "",
      category_id: product.category_id ? String(product.category_id) : "",
    });
    setProductManagementError("");
    setProductManagementMessage("");
  }

  async function saveManagedProduct(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavingProduct(true);
    setProductManagementError("");
    setProductManagementMessage("");

    try {
      const response = await fetch(
        editingProductId
          ? `/api/products?id=${editingProductId}`
          : "/api/products",
        {
          method: editingProductId ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            product_name: productForm.product_name.trim(),
            description: productForm.description.trim(),
            price: Number(productForm.price),
            image: productForm.image.trim() || null,
            category_id: productForm.category_id
              ? Number(productForm.category_id)
              : null,
          }),
        }
      );
      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Unable to save product.");
      }

      setProductManagementMessage(
        editingProductId ? "Product updated successfully." : "Product created successfully."
      );
      resetProductForm();
      await loadManagedProducts();
    } catch (saveError) {
      setProductManagementError(
        saveError instanceof Error
          ? saveError.message
          : "Unable to save product."
      );
    } finally {
      setSavingProduct(false);
    }
  }

  async function deleteManagedProduct(productId: number) {
    if (
      !window.confirm(
        "Delete this product? Products with order history or dependent files will be preserved."
      )
    ) {
      return;
    }

    setProductManagementError("");
    setProductManagementMessage("");

    try {
      const response = await fetch(`/api/products?id=${productId}`, {
        method: "DELETE",
        credentials: "include",
      });
      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Unable to delete product.");
      }

      setProductManagementMessage(data.message || "Product deleted.");
      await loadManagedProducts();
    } catch (deleteError) {
      setProductManagementError(
        deleteError instanceof Error
          ? deleteError.message
          : "Unable to delete product."
      );
    }
  }

  function searchCustomerDirectory(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoadingCustomers(true);
    setCustomerManagementError("");
    void loadCustomerPage(1, customerSearch.trim());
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
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold">Product management</h2>
                  <p className="mt-1 text-sm text-[#806b62]">
                    Add, edit, and remove products. Products with order history
                    or dependent files are preserved.
                  </p>
                </div>
                <input
                  type="search"
                  value={productSearch}
                  onChange={(event) => setProductSearch(event.target.value)}
                  placeholder="Search products"
                  aria-label="Search products"
                  className="w-full rounded-lg border border-[#cdbba5] px-3 py-2 sm:w-64"
                />
              </div>

              <form
                onSubmit={saveManagedProduct}
                className="mt-5 grid gap-3 md:grid-cols-2"
              >
                <input
                  required
                  value={productForm.product_name}
                  onChange={(event) =>
                    setProductForm({
                      ...productForm,
                      product_name: event.target.value,
                    })
                  }
                  placeholder="Product name"
                  aria-label="Product name"
                  className="rounded-lg border border-[#cdbba5] px-3 py-2"
                />
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={productForm.price}
                  onChange={(event) =>
                    setProductForm({ ...productForm, price: event.target.value })
                  }
                  placeholder="Price (LKR)"
                  aria-label="Product price in LKR"
                  className="rounded-lg border border-[#cdbba5] px-3 py-2"
                />
                <textarea
                  rows={2}
                  value={productForm.description}
                  onChange={(event) =>
                    setProductForm({
                      ...productForm,
                      description: event.target.value,
                    })
                  }
                  placeholder="Description"
                  aria-label="Product description"
                  className="rounded-lg border border-[#cdbba5] px-3 py-2"
                />
                <div className="grid gap-3">
                  <input
                    type="url"
                    value={productForm.image}
                    onChange={(event) =>
                      setProductForm({
                        ...productForm,
                        image: event.target.value,
                      })
                    }
                    placeholder="Image URL (optional)"
                    aria-label="Product image URL"
                    className="rounded-lg border border-[#cdbba5] px-3 py-2"
                  />
                  <select
                    value={productForm.category_id}
                    onChange={(event) =>
                      setProductForm({
                        ...productForm,
                        category_id: event.target.value,
                      })
                    }
                    aria-label="Product category"
                    className="rounded-lg border border-[#cdbba5] bg-white px-3 py-2"
                  >
                    <option value="">Uncategorized</option>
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
                <div className="flex flex-wrap gap-3 md:col-span-2">
                  <button
                    type="submit"
                    disabled={savingProduct}
                    className="rounded-lg bg-[#651b32] px-5 py-2 font-bold text-white disabled:opacity-50"
                  >
                    {savingProduct
                      ? "Saving..."
                      : editingProductId
                        ? "Save changes"
                        : "Add product"}
                  </button>
                  {editingProductId !== null && (
                    <button
                      type="button"
                      onClick={resetProductForm}
                      className="rounded-lg border border-[#cdbba5] px-5 py-2"
                    >
                      Cancel edit
                    </button>
                  )}
                </div>
              </form>

              {productManagementError && (
                <p role="alert" className="mt-4 rounded-lg bg-red-100 p-3 text-red-700">
                  {productManagementError}
                </p>
              )}
              {productManagementMessage && (
                <p role="status" className="mt-4 rounded-lg bg-[#f1e7e8] p-3 text-[#651b32]">
                  {productManagementMessage}
                </p>
              )}

              {loadingProducts ? (
                <p className="mt-5 text-[#806b62]">Loading products...</p>
              ) : (
                <div className="mt-5 space-y-3">
                  {managedProducts
                    .filter((product) => {
                      const term = productSearch.trim().toLowerCase();
                      return (
                        !term ||
                        product.product_name.toLowerCase().includes(term) ||
                        (product.category_name || "").toLowerCase().includes(term)
                      );
                    })
                    .map((product) => (
                      <article
                        key={product.product_id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#eadcc9] p-4"
                      >
                        <div>
                          <p className="font-bold">{product.product_name}</p>
                          <p className="text-sm text-[#806b62]">
                            {product.category_name || "Uncategorized"} · LKR{" "}
                            {Number(product.price).toFixed(2)}
                          </p>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => editManagedProduct(product)}
                            className="rounded-lg border border-[#cdbba5] px-3 py-2 text-sm"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void deleteManagedProduct(product.product_id)
                            }
                            className="rounded-lg bg-red-100 px-3 py-2 text-sm font-semibold text-red-700"
                          >
                            Delete
                          </button>
                        </div>
                      </article>
                    ))}
                  {managedProducts.length === 0 && (
                    <p className="text-sm text-[#806b62]">No products found.</p>
                  )}
                </div>
              )}
            </section>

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
                            {formatAdminDate(payment.created_at)}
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

            <section className="mt-8 rounded-xl border border-[#eadcc9] bg-white p-5">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold">Customer management</h2>
                  <p className="mt-1 text-sm text-[#806b62]">
                    Search and review customer accounts. This directory is
                    read-only; it does not delete accounts or order history.
                  </p>
                </div>
                <form
                  onSubmit={searchCustomerDirectory}
                  className="flex w-full gap-2 sm:w-auto"
                >
                  <input
                    type="search"
                    value={customerSearch}
                    onChange={(event) => setCustomerSearch(event.target.value)}
                    placeholder="Search name or email"
                    aria-label="Search customers by name or email"
                    className="min-w-0 flex-1 rounded-lg border border-[#cdbba5] px-3 py-2 sm:w-64"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-[#651b32] px-4 py-2 font-bold text-white"
                  >
                    Search
                  </button>
                </form>
              </div>

              {customerManagementError && (
                <p role="alert" className="mt-4 rounded-lg bg-red-100 p-3 text-red-700">
                  {customerManagementError}
                </p>
              )}

              {loadingCustomers ? (
                <p className="mt-5 text-[#806b62]">Loading customers...</p>
              ) : customerDirectory.length === 0 ? (
                <p className="mt-5 text-[#806b62]">No customers found.</p>
              ) : (
                <div className="mt-5 space-y-3">
                  {customerDirectory.map((customer) => (
                    <article
                      key={customer.user_id}
                      className="rounded-lg border border-[#eadcc9] p-4"
                    >
                      <p className="font-bold">{customer.name}</p>
                      <p className="text-sm text-[#806b62]">{customer.email}</p>
                      <p className="mt-1 text-xs text-[#806b62]">
                        Customer #{customer.user_id}
                      </p>
                    </article>
                  ))}
                </div>
              )}

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm text-[#806b62]">
                <span>
                  {customerPage.total} customer
                  {customerPage.total === 1 ? "" : "s"} · Page{" "}
                  {customerPage.page} of {Math.max(customerPage.totalPages, 1)}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={loadingCustomers || customerPage.page <= 1}
                    onClick={() => {
                      setLoadingCustomers(true);
                      setCustomerManagementError("");
                      void loadCustomerPage(
                        customerPage.page - 1,
                        customerSearch.trim()
                      );
                    }}
                    className="rounded-lg border border-[#cdbba5] px-3 py-2 disabled:opacity-50"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={
                      loadingCustomers ||
                      customerPage.page >= customerPage.totalPages
                    }
                    onClick={() => {
                      setLoadingCustomers(true);
                      setCustomerManagementError("");
                      void loadCustomerPage(
                        customerPage.page + 1,
                        customerSearch.trim()
                      );
                    }}
                    className="rounded-lg border border-[#cdbba5] px-3 py-2 disabled:opacity-50"
                  >
                    Next
                  </button>
                </div>
              </div>
            </section>
          </>
        )}
      </div>
    </main>
  );
}
