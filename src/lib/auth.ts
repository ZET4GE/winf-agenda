import "server-only";
import { cookies } from "next/headers";
import { COOKIE_NAME, cookieOptions, signSession, verifyToken } from "./session";

export async function createSession() {
  (await cookies()).set(COOKIE_NAME, await signSession(), cookieOptions);
}

export async function deleteSession() {
  (await cookies()).delete(COOKIE_NAME);
}

/** Primera línea de cada Server Action y route handler: no depender solo del middleware. */
export async function requireSession() {
  if (!(await verifyToken((await cookies()).get(COOKIE_NAME)?.value))) {
    throw new Error("No autorizado");
  }
}
