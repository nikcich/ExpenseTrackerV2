import { useState, type FormEvent } from "react";
import { Button } from "@chakra-ui/react";
import { login } from "./auth";
import styles from "./LoginScreen.module.scss";

export function LoginScreen() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const message = await login(username, password);
    if (message) {
      setError(message);
      setBusy(false);
    }
  };

  return (
    <div className={styles.screen}>
      <form className={styles.card} onSubmit={submit}>
        <div>
          <h1 className={styles.title}>Expense Tracker</h1>
          <p className={styles.subtitle}>Sign in to see your data.</p>
        </div>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>Username</span>
          <input
            className={styles.fieldInput}
            autoFocus
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </label>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>Password</span>
          <input
            className={styles.fieldInput}
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && <p className={styles.error}>{error}</p>}
        <Button type="submit" colorPalette="blue" loading={busy} disabled={!username || !password}>
          Sign in
        </Button>
      </form>
    </div>
  );
}
