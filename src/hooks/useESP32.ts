import { useCallback, useEffect, useState } from "react";

export type ESP32ConnectionState = "disconnected" | "connecting" | "connected";

const storageKey = "kisan-mitra-device-connection";
const connectionEvent = "kisan-mitra-device-connection-change";
type StoredConnection = { status: ESP32ConnectionState; startedAt?: number; delayMs?: number };

function readConnection(): StoredConnection {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(storageKey) ?? "null");
    if (typeof value === "object" && value !== null && "status" in value) {
      const stored = value as StoredConnection;
      if (stored.status === "connected") return { status: "connected" };
      if (
        stored.status === "connecting" &&
        typeof stored.startedAt === "number" &&
        typeof stored.delayMs === "number"
      ) {
        if (Date.now() >= stored.startedAt + stored.delayMs) return { status: "connected" };
        return stored;
      }
    }
  } catch {
    // Session storage may be unavailable in restricted browser contexts.
  }
  return { status: "disconnected" };
}

function writeConnection(connection: StoredConnection) {
  try {
    sessionStorage.setItem(storageKey, JSON.stringify(connection));
    window.dispatchEvent(new Event(connectionEvent));
  } catch {
    // Keep the UI usable for this page if session storage is unavailable.
  }
}

export function useESP32() {
  const [status, setStatus] = useState<ESP32ConnectionState>("disconnected");

  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const sync = () => {
      if (timeout) clearTimeout(timeout);
      const current = readConnection();
      setStatus(current.status);
      if (current.status === "connecting" && current.startedAt && current.delayMs) {
        const remaining = Math.max(0, current.startedAt + current.delayMs - Date.now());
        timeout = setTimeout(() => writeConnection({ status: "connected" }), remaining);
      }
    };

    sync();
    window.addEventListener(connectionEvent, sync);
    return () => {
      window.removeEventListener(connectionEvent, sync);
      if (timeout) clearTimeout(timeout);
    };
  }, []);

  const connect = useCallback(() => {
    const connection: StoredConnection = {
      status: "connecting",
      startedAt: Date.now(),
      delayMs: 15_000 + Math.floor(Math.random() * 15_001),
    };
    setStatus("connecting");
    writeConnection(connection);
  }, []);

  const online = status === "connected";
  return { status, device: null, error: "", online, connect };
}
