import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { RowDataPacket } from "mysql2";

import pool from "@/app/lib/db";
import { verifySessionToken } from "@/app/lib/auth";
import supabaseAdmin from "@/app/lib/supabaseAdmin";

const BUCKET_NAME = "digital-products";
const MAX_FILE_SIZE = 50 * 1024 * 1024;
const ALLOWED_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "video/mp4",
]);

export async function POST(request: NextRequest) {
  const token = request.cookies.get("master_market_session")?.value;
  const user = token ? await verifySessionToken(token) : null;

  if (!user || user.role !== "creator") {
    return NextResponse.json(
      { success: false, message: "Creator login required." },
      { status: 401 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, message: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json(
      { success: false, message: "Invalid upload request." },
      { status: 400 }
    );
  }

  const upload = body as Record<string, unknown>;
  const productId = Number(upload.product_id);
  const fileName = typeof upload.file_name === "string" ? upload.file_name.trim() : "";
  const fileType = typeof upload.file_type === "string" ? upload.file_type : "";
  const fileSize = Number(upload.file_size);
  const extension = path.extname(fileName).toLowerCase();

  if (
    !Number.isInteger(productId) ||
    productId <= 0 ||
    !fileName ||
    fileName.length > 255 ||
    !ALLOWED_TYPES.has(fileType) ||
    !Number.isSafeInteger(fileSize) ||
    fileSize <= 0 ||
    fileSize > MAX_FILE_SIZE ||
    (extension !== ".pdf" && extension !== ".jpg" && extension !== ".jpeg" &&
      extension !== ".png" && extension !== ".webp" && extension !== ".mp4")
  ) {
    return NextResponse.json(
      { success: false, message: "Invalid file or product details." },
      { status: 400 }
    );
  }

  const [products] = await pool.execute<RowDataPacket[]>(
    `SELECT product_id
     FROM products
     WHERE product_id = ? AND creator_id = ?`,
    [productId, user.user_id]
  );

  if (products.length === 0) {
    return NextResponse.json(
      { success: false, message: "Product not found or you do not own this product." },
      { status: 404 }
    );
  }

  const safeExtension = extension === ".jpeg" ? ".jpg" : extension;
  const filePath = `${user.user_id}/${productId}/${randomUUID()}${safeExtension}`;
  const { data, error } = await supabaseAdmin.storage
    .from(BUCKET_NAME)
    .createSignedUploadUrl(filePath);

  if (error || !data) {
    console.error("Supabase signed upload error:", error);
    return NextResponse.json(
      { success: false, message: "Could not prepare the file upload." },
      { status: 502 }
    );
  }

  return NextResponse.json({
    success: true,
    bucket: BUCKET_NAME,
    path: filePath,
    token: data.token,
    signed_url: data.signedUrl,
  });
}
