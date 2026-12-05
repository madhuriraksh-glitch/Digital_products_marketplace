import "server-only";
import { RowDataPacket } from "mysql2";
import pool from "@/app/lib/db";

interface ProductRow extends RowDataPacket {
  product_id: number;
}

interface DependencyRow extends RowDataPacket {
  has_dependents: number;
}

export type ProductDeletionResult =
  | "deleted"
  | "not_found"
  | "has_dependents";

function isReferencedRowError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;

  const code = "code" in error ? error.code : undefined;
  const errno = "errno" in error ? error.errno : undefined;

  return code === "ER_ROW_IS_REFERENCED_2" || errno === 1451;
}

export async function deleteProductIfUnreferenced(
  productId: number,
  creatorId?: number
): Promise<ProductDeletionResult> {
  const connection = await pool.getConnection();
  let transactionStarted = false;

  try {
    await connection.beginTransaction();
    transactionStarted = true;

    const creatorFilter =
      creatorId === undefined ? "" : " AND creator_id = ?";
    const productParams =
      creatorId === undefined ? [productId] : [productId, creatorId];
    const [products] = await connection.execute<ProductRow[]>(
      `SELECT product_id
       FROM products
       WHERE product_id = ?${creatorFilter}
       FOR UPDATE`,
      productParams
    );

    if (products.length === 0) {
      await connection.rollback();
      transactionStarted = false;
      return "not_found";
    }

    const [dependencies] = await connection.execute<DependencyRow[]>(
      `SELECT EXISTS (
         SELECT 1 FROM order_items WHERE product_id = ?
         UNION ALL
         SELECT 1 FROM product_files WHERE product_id = ?
       ) AS has_dependents`,
      [productId, productId]
    );

    if (dependencies[0]?.has_dependents) {
      await connection.rollback();
      transactionStarted = false;
      return "has_dependents";
    }

    await connection.execute(
      `DELETE FROM products
       WHERE product_id = ?${creatorFilter}`,
      productParams
    );
    await connection.commit();
    transactionStarted = false;

    return "deleted";
  } catch (error) {
    if (transactionStarted) {
      await connection.rollback();
    }

    if (isReferencedRowError(error)) {
      return "has_dependents";
    }

    throw error;
  } finally {
    connection.release();
  }
}
