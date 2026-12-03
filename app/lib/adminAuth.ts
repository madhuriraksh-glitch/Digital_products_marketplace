import { RowDataPacket } from "mysql2";
import pool from "@/app/lib/db";
import { SessionUser, verifySessionToken } from "@/app/lib/auth";

interface AdminRow extends RowDataPacket {
  user_id: number;
  name: string;
  email: string;
  role: "admin";
}

export async function getCurrentAdmin(
  token: string | undefined
): Promise<SessionUser | null> {
  if (!token) return null;

  const session = await verifySessionToken(token);
  if (!session) return null;

  const [rows] = await pool.execute<AdminRow[]>(
    `SELECT user_id, name, email, role
     FROM users
     WHERE user_id = ? AND role = 'admin'
     LIMIT 1`,
    [session.user_id]
  );

  if (rows.length === 0) return null;

  const admin = rows[0];
  return {
    user_id: admin.user_id,
    name: admin.name,
    email: admin.email,
    role: admin.role,
  };
}
