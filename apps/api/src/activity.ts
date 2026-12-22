import { activity, db } from "@semai-tuai/db";

/** Records changes that leave no revision or submission behind, for the public change log. */
export async function logActivity(bookId: string, userId: string, action: string, detail = ""): Promise<void> {
  await db.insert(activity).values({ bookId, userId, action, detail: detail.slice(0, 300) });
}
