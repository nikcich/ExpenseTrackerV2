import { useEffect, useState } from "react";
import { Spinner } from "@chakra-ui/react";
import App from "@/App";
import { authState$, refreshSession, type AuthState } from "./auth";
import { LoginScreen } from "./LoginScreen";

export function WebRoot() {
  const [state, setState] = useState<AuthState>(authState$.getValue());

  useEffect(() => {
    const subscription = authState$.subscribe(setState);
    void refreshSession();
    return () => subscription.unsubscribe();
  }, []);

  if (state === "checking") {
    return (
      <div style={{ minHeight: "100dvh", display: "grid", placeItems: "center", width: "100%" }}>
        <Spinner />
      </div>
    );
  }
  if (state === "login") return <LoginScreen />;
  return <App />;
}
