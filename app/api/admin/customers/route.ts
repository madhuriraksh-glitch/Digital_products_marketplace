import { NextRequest, NextResponse } from "next/server";
import { RowDataPacket } from "mysql2";
import { getCurrentAdmin } from "@/app/lib/adminAuth";
import pool from "@/app/lib/db";

interface CustomerRow extends RowDataPacket {
  user_id: number;
  name: string;
  email: string;
}

interface CountRow extends RowDataPacket {
  total: number;
}

const PAGE_SIZE = 25;

export async function GET(request: NextRequest) {
  try {
    const token = request.cookies.get("master_market_session")?.value;
    if (!(await getCurrentAdmin(token))) {
      return NextResponse.json(
        { success: false, message: "Admin access required." },
        { status: 403 }
      );
    }

    const searchParams = request.nextUrl.searchParams;
    const pageValue = searchParams.get("page") || "1";
    const page = Number(pageValue);
    const search = (searchParams.get("search") || "").trim();
    const offset = (page - 1) * PAGE_SIZE;

    if (
      !/^[1-9]\d*$/.test(pageValue) ||
      !Number.isSafeInteger(page) ||
      !Number.isSafeInteger(offset) ||
      search.length > 100
    ) {
      return NextResponse.json(
        { success: false, message: "Invalid customer search." },
        { status: 400 }
      );
    }

    const searchClause = search
      ? " AND (name LIKE ? OR email LIKE ?)"
      : "";
    const searchValues = search ? [`%${search}%`, `%${search}%`] : [];

    const [countRows] = await pool.execute<CountRow[]>(
      `SELECT COUNT(*) AS total
       FROM users
       WHERE role = 'customer'${searchClause}`,
      searchValues
    );
    const [customers] = await pool.execute<CustomerRow[]>(
      `SELECT user_id, name, email
       FROM users
       WHERE role = 'customer'${searchClause}
       ORDER BY user_id DESC
       LIMIT ${PAGE_SIZE} OFFSET ${offset}`,
      searchValues
    );
    const total = Number(countRows[0]?.total || 0);

    return NextResponse.json({
      success: true,
      customers,
      pagination: {
        page,
        pageSize: PAGE_SIZE,
        total,
        totalPages: Math.ceil(total / PAGE_SIZE),
      },
    });
  } catch (error) {
    console.error("Admin customers error:", error);
    return NextResponse.json(
      { success: false, message: "Unable to load customers." },
      { status: 500 }
    );
  }
}
