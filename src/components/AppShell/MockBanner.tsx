import { useSyncExternalStore } from "react";
import { mockMode$ } from "@/services/ServiceProvider";

export const MockBanner = () => {
  const enabled = useSyncExternalStore(
    (cb) => {
      const s = mockMode$.subscribe(cb);
      return () => s.unsubscribe();
    },
    () => mockMode$.getValue(),
  );
  if (!enabled) return null;
  return (
    <div
      style={{
        background: "var(--fg-warning)",
        color: "var(--chakra-colors-fg-inverted)",
        textAlign: "center",
        padding: "0.3rem 1rem",
        fontSize: "0.75rem",
        fontWeight: 600,
        letterSpacing: "0.05em",
        textTransform: "uppercase",
        flexShrink: 0,
      }}
    >
      ⚡ Mock Data Mode — all data is simulated
    </div>
  );
};
