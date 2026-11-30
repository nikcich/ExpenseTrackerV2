import { BehaviorSubject } from "rxjs";

export type AuthState = "checking" | "login" | "ready";

export const authState$ = new BehaviorSubject<AuthState>("checking");

type SessionInfo = { authRequired: boolean; authenticated: boolean };

export async function refreshSession(): Promise<void> {
  try {
    const res = await fetch("api/session", { credentials: "same-origin" });
    const info = (await res.json()) as SessionInfo;
    authState$.next(!info.authRequired || info.authenticated ? "ready" : "login");
  } catch {
    authState$.next("login");
  }
}

export async function login(username: string, password: string): Promise<string | null> {
  try {
    const res = await fetch("api/login", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    if (res.ok) {
      authState$.next("ready");
      return null;
    }
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    return body?.error ?? "Couldn't sign in";
  } catch {
    return "Couldn't reach the server";
  }
}
