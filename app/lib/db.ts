import "server-only";
import mysql from "mysql2/promise";

const port =
  process.env.DB_PORT === undefined ? 4000 : Number(process.env.DB_PORT);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("DB_PORT must be an integer between 1 and 65535.");
}

const ca = process.env.DB_SSL_CA?.replace(/\\n/g, "\n");

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  ssl: {
    minVersion: "TLSv1.2",
    rejectUnauthorized: true,
    verifyIdentity: true,
    ...(ca ? { ca } : {}),
  },
  waitForConnections: true,
  connectionLimit: 10,
});

export default pool;