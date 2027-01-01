
/*
============================================================================
Server-Side Authentication Utility
============================================================================

Purpose:
  Resolves the currently authenticated user in Next.js Server Components
  by validating the existing session through the backend API.

Responsibilities:
  - Reads the EvalSuite session cookie from the incoming request.
  - Forwards the session cookie to the backend authentication endpoint.
  - Retrieves the authenticated user's information.
  - Returns null when the session is missing or authentication fails.

Security:
  - Restricted to server-side execution using the server-only package.
  - Disables fetch caching to ensure the authentication response is fresh.
  - Does not expose the session cookie to client-side components.

============================================================================
*/

import "server-only";
import { cookies } from "next/headers";
import type { User } from "@/types/api";

/*
============================================================================
Authenticated User Resolution
============================================================================
*/

// Resolves the signed-in user by forwarding the request's session cookie
// to the backend. Returns null when no session exists, the API rejects the
// request, or the backend request fails.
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
