import { NextRequest, NextResponse } from "next/server";
import { ResultSetHeader, RowDataPacket } from "mysql2";
import pool from "../../lib/db";
import { getCurrentAdmin } from "@/app/lib/adminAuth";
import { deleteProductIfUnreferenced } from "@/app/lib/deleteProduct";

async function requireAdmin(request: NextRequest) {
  const token = request.cookies.get("master_market_session")?.value;
  return getCurrentAdmin(token);
}

// GET - Fetch all products
export async function GET() {
  try {
    const [rows] = await pool.query(`
      SELECT 
        p.product_id,
        p.product_name,
        p.description,
        p.price,
        p.image,
        p.category_id,
        c.category_name
      FROM products p
      LEFT JOIN categories c
      ON p.category_id = c.category_id
      ORDER BY p.product_id DESC
    `);

    return NextResponse.json({
      success: true,
      products: rows,
    });
  } catch (error) {
    console.error("GET Products Error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to fetch products",
      },
      { status: 500 }
    );
  }
}

// POST - Add a new product
export async function POST(request: NextRequest) {
  try {
    if (!(await requireAdmin(request))) {
      return NextResponse.json(
        { success: false, message: "Admin access required." },
        { status: 403 }
      );
    }
    const body = await request.json();

    const {
      product_name,
      description,
      price,
      image,
      category_id,
      creator_id,
    } = body;

    if (
      typeof product_name !== "string" ||
      !product_name.trim() ||
      price === undefined ||
      price === null ||
      !Number.isFinite(Number(price)) ||
      Number(price) <= 0
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Valid product name and price are required",
        },
        { status: 400 }
      );
    }

    const [result] = await pool.execute<ResultSetHeader>(
      `INSERT INTO products
       (product_name, description, price, image, category_id, creator_id)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        product_name.trim(),
        description ?? null,
        Number(price),
        image ?? null,
        category_id ?? null,
        creator_id ?? null,
      ]
    );

    return NextResponse.json(
      {
        success: true,
        message: "Product added successfully",
        product_id: result.insertId,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST Product Error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to add product",
      },
      { status: 500 }
    );
  }
}

// PUT - Update an existing product
export async function PUT(request: NextRequest) {
  try {
    if (!(await requireAdmin(request))) {
      return NextResponse.json(
        { success: false, message: "Admin access required." },
        { status: 403 }
      );
    }
    const { searchParams } = new URL(request.url);
    const product_id = searchParams.get("id");

    const body = await request.json();

    const { product_name, description, price, image, category_id } = body;
    const hasImage = Object.prototype.hasOwnProperty.call(body, "image");
    const hasCategory = Object.prototype.hasOwnProperty.call(
      body,
      "category_id"
    );
    const parsedCategoryId =
      category_id === null ? null : Number(category_id);

    if (
      !product_id ||
      !Number.isInteger(Number(product_id)) ||
      Number(product_id) <= 0 ||
      typeof product_name !== "string" ||
      !product_name.trim() ||
      price === undefined ||
      price === null ||
      !Number.isFinite(Number(price)) ||
      Number(price) <= 0 ||
      (hasImage && image !== null && typeof image !== "string") ||
      (hasCategory &&
        parsedCategoryId !== null &&
        (!Number.isInteger(parsedCategoryId) || parsedCategoryId <= 0))
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Valid product ID, name and price are required",
        },
        { status: 400 }
      );
    }

    const updateFields = [
      "product_name = ?",
      "description = ?",
      "price = ?",
    ];
    const updateValues: Array<string | number | null> = [
      product_name.trim(),
      description ?? null,
      Number(price),
    ];

    if (hasImage) {
      updateFields.push("image = ?");
      updateValues.push(typeof image === "string" ? image.trim() || null : null);
    }

    if (hasCategory) {
      updateFields.push("category_id = ?");
      updateValues.push(parsedCategoryId);
    }

    const [result] = await pool.execute<ResultSetHeader>(
      `UPDATE products
       SET ${updateFields.join(", ")}
       WHERE product_id = ?`,
      [...updateValues, Number(product_id)]
    );

    if (result.affectedRows === 0) {
      const [existingProducts] = await pool.execute<RowDataPacket[]>(
        "SELECT product_id FROM products WHERE product_id = ? LIMIT 1",
        [Number(product_id)]
      );

      if (existingProducts.length > 0) {
        return NextResponse.json({
          success: true,
          message: "Product updated successfully",
        });
      }

      return NextResponse.json(
        {
          success: false,
          message: "Product not found",
        },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Product updated successfully",
    });
  } catch (error) {
    console.error("PUT Product Error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to update product",
      },
      { status: 500 }
    );
  }
}

// DELETE - Delete a product
export async function DELETE(request: NextRequest) {
  try {
    if (!(await requireAdmin(request))) {
      return NextResponse.json(
        { success: false, message: "Admin access required." },
        { status: 403 }
      );
    }
    const { searchParams } = new URL(request.url);
    const product_id = searchParams.get("id");

    if (
      !product_id ||
      !Number.isInteger(Number(product_id)) ||
      Number(product_id) <= 0
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Valid product ID is required",
        },
        { status: 400 }
      );
    }

    const result = await deleteProductIfUnreferenced(Number(product_id));
    if (result === "not_found") {
      return NextResponse.json(
        {
          success: false,
          message: "Product not found",
        },
        { status: 404 }
      );
    }

    if (result === "has_dependents") {
      return NextResponse.json(
        {
          success: false,
          message:
            "This product has order history or dependent files and cannot be deleted. Its records were preserved.",
        },
        { status: 409 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Product deleted successfully",
    });
  } catch (error) {
    console.error("DELETE Product Error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to delete product",
      },
      { status: 500 }
    );
  }
}