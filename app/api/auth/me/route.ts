import { NextRequest, NextResponse } from "next/server";
import { verifySessionToken } from "@/app/lib/auth";
import pool from "@/app/lib/db";
import { RowDataPacket } from "mysql2";

interface SessionUserRow extends RowDataPacket {
  user_id: number;
  name: string;
  email: string;
  role: "customer" | "creator" | "admin";
}

export async function GET(request: NextRequest) {
  try {
    const token = request.cookies.get("master_market_session")?.value;

    if (!token) {
      return NextResponse.json(
        { success: false, message: "Not logged in." },
        { status: 401 }
      );
    }

    const user = await verifySessionToken(token);

    if (!user) {
      return NextResponse.json(
        { success: false, message: "Session expired." },
        { status: 401 }
      );
    }

    const [rows] = await pool.execute<SessionUserRow[]>(
      `SELECT user_id, name, email, role
       FROM users
       WHERE user_id = ?
       LIMIT 1`,
      [user.user_id]
    );

    if (rows.length === 0) {
      return NextResponse.json(
        { success: false, message: "Session user no longer exists." },
        { status: 401 }
      );
    }

    const databaseUser = rows[0];

    return NextResponse.json({
      success: true,
      user: {
        user_id: databaseUser.user_id,
        name: databaseUser.name,
        email: databaseUser.email,
        role: databaseUser.role,
      },
    });
  } catch {
    return NextResponse.json(
      { success: false, message: "Unable to verify session." },
      { status: 500 }
    );
  }
}