import { NextRequest, NextResponse } from "next/server";
import { verifySessionToken } from "@/app/lib/auth";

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

    return NextResponse.json({
      success: true,
      user,
    });
  } catch {
    return NextResponse.json(
      { success: false, message: "Unable to verify session." },
      { status: 500 }
    );
  }
}