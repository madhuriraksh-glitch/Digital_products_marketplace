import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { ResultSetHeader, RowDataPacket } from "mysql2";
import pool from "@/app/lib/db";
import { createSessionToken, SessionUser } from "@/app/lib/auth";

const bootstrapLockName = "master_market_admin_bootstrap";

interface LockRow extends RowDataPacket {
  acquired: number | null;
}

interface AdminExistsRow extends RowDataPacket {
  user_id: number;
}

interface ExistingUserRow extends RowDataPacket {
  user_id: number;
}

function secretsMatch(candidate: string, configured: string) {
  const candidateBuffer = Buffer.from(candidate);
  const configuredBuffer = Buffer.from(configured);

  return (
    candidateBuffer.length === configuredBuffer.length &&
    timingSafeEqual(candidateBuffer, configuredBuffer)
  );
}

export async function POST(request: NextRequest) {
  const configuredSecret = process.env.ADMIN_BOOTSTRAP_SECRET;

  try {
    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, message: "Invalid JSON request body." },
        { status: 400 }
      );
    }

    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { success: false, message: "Invalid JSON request body." },
        { status: 400 }
      );
    }

    const {
      name: nameValue,
      email: emailValue,
      password: passwordValue,
      bootstrapSecret: secretValue,
    } = body as {
      name?: unknown;
      email?: unknown;
      password?: unknown;
      bootstrapSecret?: unknown;
    };
    const name = typeof nameValue === "string" ? nameValue.trim() : "";
    const email =
      typeof emailValue === "string" ? emailValue.trim().toLowerCase() : "";
    const password = typeof passwordValue === "string" ? passwordValue : "";
    const bootstrapSecret =
      typeof secretValue === "string" ? secretValue : "";

    if (
      !name ||
      name.length > 100 ||
      !email ||
      email.length > 254 ||
      !password ||
      !bootstrapSecret
    ) {
      return NextResponse.json(
        { success: false, message: "Valid name, email, password, and setup secret are required." },
        { status: 400 }
      );
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { success: false, message: "Enter a valid email address." },
        { status: 400 }
      );
    }

    if (password.length < 12 || Buffer.byteLength(password, "utf8") > 72) {
      return NextResponse.json(
        { success: false, message: "Admin password must be at least 12 characters and no more than 72 UTF-8 bytes." },
        { status: 400 }
      );
    }

    if (
      !configuredSecret ||
      configuredSecret.length < 32 ||
      !secretsMatch(bootstrapSecret, configuredSecret)
    ) {
      return NextResponse.json(
        { success: false, message: "Admin setup is unavailable or the setup secret is invalid." },
        { status: 401 }
      );
    }

    const connection = await pool.getConnection();
    let lockAcquired = false;
    let transactionStarted = false;

    try {
      const [lockRows] = await connection.query<LockRow[]>(
        "SELECT GET_LOCK(?, 10) AS acquired",
        [bootstrapLockName]
      );

      if (Number(lockRows[0]?.acquired) !== 1) {
        return NextResponse.json(
          { success: false, message: "Admin setup is currently unavailable. Try again shortly." },
          { status: 503 }
        );
      }

      lockAcquired = true;
      await connection.beginTransaction();
      transactionStarted = true;

      const [admins] = await connection.execute<AdminExistsRow[]>(
        `SELECT user_id
         FROM users
         WHERE role = 'admin'
         LIMIT 1`
      );

      if (admins.length > 0) {
        await connection.rollback();
        transactionStarted = false;
        return NextResponse.json(
          { success: false, message: "Admin setup has already been completed." },
          { status: 409 }
        );
      }

      const [existingUsers] = await connection.execute<ExistingUserRow[]>(
        "SELECT user_id FROM users WHERE email = ? LIMIT 1",
        [email]
      );

      if (existingUsers.length > 0) {
        await connection.rollback();
        transactionStarted = false;
        return NextResponse.json(
          { success: false, message: "This email is already registered." },
          { status: 409 }
        );
      }

      const hashedPassword = await bcrypt.hash(password, 12);
      const [result] = await connection.execute<ResultSetHeader>(
        `INSERT INTO users (name, email, password, role)
         VALUES (?, ?, ?, 'admin')`,
        [name, email, hashedPassword]
      );

      await connection.commit();
      transactionStarted = false;

      const user: SessionUser = {
        user_id: result.insertId,
        name,
        email,
        role: "admin",
      };
      const token = await createSessionToken(user);
      const response = NextResponse.json({
        success: true,
        message: "Admin account created successfully.",
        user,
      });

      response.cookies.set("master_market_session", token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 24 * 7,
      });

      return response;
    } catch (error) {
      if (transactionStarted) {
        try {
          await connection.rollback();
        } catch (rollbackError) {
          console.error("Admin bootstrap rollback error:", rollbackError);
        }
      }
      throw error;
    } finally {
      if (lockAcquired) {
        try {
          await connection.query("SELECT RELEASE_LOCK(?)", [
            bootstrapLockName,
          ]);
        } catch (releaseError) {
          console.error("Admin bootstrap lock release error:", releaseError);
        }
      }
      connection.release();
    }
  } catch (error) {
    console.error("Admin bootstrap error:", error);
    return NextResponse.json(
      { success: false, message: "Unable to set up the admin account." },
      { status: 500 }
    );
  }
}
