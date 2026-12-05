import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { randomUUID } from "crypto";
import path from "path";
import { ResultSetHeader, RowDataPacket } from "mysql2";

import pool from "@/app/lib/db";
import { verifySessionToken } from "@/app/lib/auth";
import supabaseAdmin from "@/app/lib/supabaseAdmin";

const BUCKET_NAME = "digital-products";
const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50 MB

const ALLOWED_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "video/mp4",
];

export async function POST(request: NextRequest) {
  let uploadedFilePath: string | null = null;

  try {
    // 1. Verify creator login
    const cookieStore = await cookies();
    const token = cookieStore.get("master_market_session")?.value;

    if (!token) {
      return NextResponse.json(
        { error: "Please log in first." },
        { status: 401 }
      );
    }

    const user = await verifySessionToken(token);

    if (!user || user.role !== "creator") {
      return NextResponse.json(
        { error: "Only creators can upload product files." },
        { status: 403 }
      );
    }

    if (request.headers.get("content-type")?.includes("application/json")) {
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return NextResponse.json(
          { success: false, error: "Invalid JSON request body." },
          { status: 400 }
        );
      }

      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return NextResponse.json(
          { success: false, error: "Invalid file metadata." },
          { status: 400 }
        );
      }

      const metadata = body as Record<string, unknown>;
      const productId = Number(metadata.product_id);
      const fileName = typeof metadata.file_name === "string" ? metadata.file_name.trim() : "";
      const filePath = typeof metadata.file_path === "string" ? metadata.file_path : "";
      const fileType = typeof metadata.file_type === "string" ? metadata.file_type : "";
      const fileSize = Number(metadata.file_size);

      if (
        !Number.isInteger(productId) ||
        productId <= 0 ||
        !fileName ||
        fileName.length > 255 ||
        !filePath ||
        !ALLOWED_TYPES.includes(fileType) ||
        !Number.isSafeInteger(fileSize) ||
        fileSize <= 0 ||
        fileSize > MAX_FILE_SIZE
      ) {
        return NextResponse.json(
          { success: false, error: "Invalid file metadata." },
          { status: 400 }
        );
      }

      const [products] = await pool.execute<RowDataPacket[]>(
        `SELECT product_id
         FROM products
         WHERE product_id = ? AND creator_id = ?`,
        [productId, user.user_id]
      );

      if (!products.length) {
        return NextResponse.json(
          { success: false, error: "Product not found or you do not own this product." },
          { status: 404 }
        );
      }

      const expectedPrefix = `${user.user_id}/${productId}/`;
      if (!filePath.startsWith(expectedPrefix)) {
        return NextResponse.json(
          { success: false, error: "Invalid file path." },
          { status: 400 }
        );
      }

      const { data, error: signedUrlError } =
        await supabaseAdmin.storage
          .from(BUCKET_NAME)
          .createSignedUrl(filePath, 60);

      if (signedUrlError || !data?.signedUrl) {
        return NextResponse.json(
          { success: false, error: "The uploaded file could not be verified." },
          { status: 400 }
        );
      }

      const [result] = await pool.execute<ResultSetHeader>(
        `INSERT INTO product_files
         (product_id, uploaded_by, file_name, file_path, file_type, file_size)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [productId, user.user_id, fileName, filePath, fileType, fileSize]
      );

      return NextResponse.json(
        {
          success: true,
          message: "File uploaded successfully.",
          file_id: result.insertId,
          file_name: fileName,
          file_path: filePath,
        },
        { status: 201 }
      );
    }

    // 2. Read uploaded form data
    const formData = await request.formData();

    const file = formData.get("file");
    const productId = Number(formData.get("product_id"));

    if (!(file instanceof File) || !Number.isInteger(productId) || productId <= 0) {
      return NextResponse.json(
        { error: "A valid file and product ID are required." },
        { status: 400 }
      );
    }

    if (file.size === 0 || file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: "File must be between 1 byte and 50 MB." },
        { status: 400 }
      );
    }

    if (!ALLOWED_TYPES.includes(file.type)) {
      return NextResponse.json(
        { error: "Only PDF, JPG, PNG, WEBP and MP4 files are allowed." },
        { status: 400 }
      );
    }

    // 3. Confirm that this product belongs to the logged-in creator
    const [products] = await pool.execute<RowDataPacket[]>(
      `SELECT product_id
       FROM products
       WHERE product_id = ? AND creator_id = ?`,
      [productId, user.user_id]
    );

    if (!products.length) {
      return NextResponse.json(
        { error: "Product not found or you do not own this product." },
        { status: 404 }
      );
    }

    // 4. Create a safe unique storage path
    const extension = path.extname(file.name).toLowerCase();
    const safeFileName = `${randomUUID()}${extension}`;
    uploadedFilePath = `${user.user_id}/${productId}/${safeFileName}`;

    // 5. Upload file to private Supabase Storage
    const fileBuffer = Buffer.from(await file.arrayBuffer());

    const { error: uploadError } = await supabaseAdmin.storage
      .from(BUCKET_NAME)
      .upload(uploadedFilePath, fileBuffer, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadError) {
      throw new Error(uploadError.message);
    }

    // 6. Save file details in MySQL
    const [result] = await pool.execute<ResultSetHeader>(
      `INSERT INTO product_files
       (product_id, uploaded_by, file_name, file_path, file_type, file_size)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        productId,
        user.user_id,
        file.name,
        uploadedFilePath,
        file.type,
        file.size,
      ]
    );

    return NextResponse.json(
      {
        message: "File uploaded successfully.",
        file_id: result.insertId,
        file_name: file.name,
        file_path: uploadedFilePath,
      },
      { status: 201 }
    );
  } catch (error) {
    // Remove the storage object if the MySQL insert failed
    if (uploadedFilePath) {
      await supabaseAdmin.storage
        .from(BUCKET_NAME)
        .remove([uploadedFilePath])
        .catch(() => {});
    }

    console.error("Creator file upload error:", error);

    return NextResponse.json(
      { error: "File upload failed. Please try again." },
      { status: 500 }
    );
  }
}