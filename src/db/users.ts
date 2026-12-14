import { and, desc, eq, notLike } from 'drizzle-orm';
import { db } from './index.ts';
import { users } from './schema.ts';

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string,
) {
  try {
    const existing = await db
      .select()
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);

    if (existing.length > 0) {
      const updated = await db
        .update(users)
        .set({ email })
        .where(eq(users.uid, uid))
        .returning();
      return updated[0];
    }

    // Check if any real (non-seed) admin exists yet; the first real user becomes Admin
    const realAdmins = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.role, 'admin'), notLike(users.uid, 'seed-%')))
      .limit(1);

    const assignedRole = realAdmins.length === 0 ? 'admin' : 'analyst';
    const fallbackUsername =
      displayName?.trim() || email.split('@')[0] || 'operator';

    const result = await db
      .insert(users)
      .values({
        uid,
        username: fallbackUsername,
        email,
        role: assignedRole,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export async function listAllUsers() {
  try {
    return await db.select().from(users).orderBy(desc(users.createdAt));
  } catch (error) {
    console.error('Failed to list users:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export async function createAnalystAccount(input: {
  username: string;
  email: string;
  role: 'admin' | 'analyst';
}) {
  try {
    const uid = `seed-user-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const inserted = await db
      .insert(users)
      .values({
        uid,
        username: input.username.trim(),
        email: input.email.trim().toLowerCase(),
        role: input.role,
        isActive: true,
      })
      .returning();
    return inserted[0];
  } catch (error) {
    console.error('Failed to create user account:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export async function updateUserAccess(
  userId: number,
  updates: { isActive?: boolean; role?: 'admin' | 'analyst' },
) {
  try {
    const updated = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, userId))
      .returning();
    return updated[0] ?? null;
  } catch (error) {
    console.error('Failed to update user access:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}
