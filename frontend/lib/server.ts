import "server-only";
import { cookies } from "next/headers";
import type { User } from "@/types/api";

/** Server Components: resolve the signed-in user by forwarding the session cookie to the API. */
export async function getServerUser(): Promise<User | null> {
  const jar = await cookies();
  const session = jar.get("evalsuite_session");
  if (!session) return null;
  const backend = process.env.BACKEND_URL ?? "http://localhost:8080";
  try {
    const res = await fetch(`${backend}/api/v1/auth/me`, {
      headers: { cookie: `evalsuite_session=${session.value}` },
      cache: "no-store",
    });
    if (!res.ok) return null;
    return ((await res.json()) as { user: User }).user;
  } catch {
    return null;
  }
}
