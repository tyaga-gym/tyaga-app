// LiveSyncClient — Hybrid WebSocket Hibernation + Pull-on-Focus + Leader Election.
// Keeps at most ONE WebSocket per browser via Web Locks API + BroadcastChannel('tyaga-sync').
// Gracefully closes socket after 60s hidden and falls back to incremental pull on focus.

export type LiveSyncStatus = "synced" | "syncing" | "just_from_telegram" | "offline";

type Listener = (event: { status: LiveSyncStatus; seq?: number; domain?: string }) => void;

export class LiveSyncClient {
  private ws: WebSocket | null = null;
  private bc: BroadcastChannel | null = null;
  private isLeader = false;
  private stopped = false;
  private hideTimer: number | null = null;
  private pingTimer: number | null = null;
  private justTimer: number | null = null;
  private readonly listeners = new Set<Listener>();
  private readonly onDirtyPull: () => Promise<void> | void;

  constructor(onDirtyPull: () => Promise<void> | void) {
    this.onDirtyPull = onDirtyPull;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(status: LiveSyncStatus, seq?: number, domain?: string) {
    for (const l of this.listeners) l({ status, seq, domain });
  }

  start(): void {
    if (typeof window === "undefined") return;
    this.stopped = false;

    if (typeof BroadcastChannel !== "undefined") {
      this.bc = new BroadcastChannel("tyaga-sync");
      this.bc.onmessage = (ev) => {
        const data = ev.data as { t?: string; seq?: number; d?: string } | undefined;
        if (data?.t === "dirty") {
          this.handleDirtySignal(data.seq, data.d);
        }
      };
    }

    document.addEventListener("visibilitychange", this.onVisibilityChange);
    window.addEventListener("online", this.onOnline);
    window.addEventListener("offline", this.onOffline);

    if (!navigator.onLine) {
      this.emit("offline");
    } else {
      this.emit("synced");
    }

    void this.acquireLeadership();
  }

  stop(): void {
    this.stopped = true;
    this.closeSocket();
    if (this.hideTimer !== null) {
      window.clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
    if (this.justTimer !== null) {
      window.clearTimeout(this.justTimer);
      this.justTimer = null;
    }
    this.bc?.close();
    this.bc = null;
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.onVisibilityChange);
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("online", this.onOnline);
      window.removeEventListener("offline", this.onOffline);
    }
  }

  private onOnline = () => {
    this.emit("syncing");
    void Promise.resolve(this.onDirtyPull()).finally(() => this.emit("synced"));
    if (this.isLeader && document.visibilityState === "visible") this.openSocket();
  };

  private onOffline = () => {
    this.closeSocket();
    this.emit("offline");
  };

  private onVisibilityChange = () => {
    if (document.visibilityState === "visible") {
      if (this.hideTimer !== null) {
        window.clearTimeout(this.hideTimer);
        this.hideTimer = null;
      }
      if (navigator.onLine) {
        void this.onDirtyPull();
        if (this.isLeader) this.openSocket();
      }
    } else {
      // Softly close WebSocket after 60s in background to save mobile battery
      this.hideTimer = window.setTimeout(() => {
        this.closeSocket();
      }, 60_000);
    }
  };

  private async acquireLeadership(): Promise<void> {
    if (typeof navigator !== "undefined" && "locks" in navigator && navigator.locks?.request) {
      try {
        await navigator.locks.request("tyaga-ws-leader", { ifAvailable: true }, async (lock) => {
          if (!lock || this.stopped) return;
          this.isLeader = true;
          if (document.visibilityState === "visible" && navigator.onLine) {
            this.openSocket();
          }
          // Hold lock until stopped
          await new Promise<void>((resolve) => {
            const check = window.setInterval(() => {
              if (this.stopped) {
                window.clearInterval(check);
                resolve();
              }
            }, 2000);
          });
          this.isLeader = false;
        });
      } catch {
        this.isLeader = true;
        this.openSocket();
      }
    } else {
      this.isLeader = true;
      if (document.visibilityState === "visible" && navigator.onLine) {
        this.openSocket();
      }
    }
  }

  private openSocket(): void {
    if (this.ws || this.stopped || typeof WebSocket === "undefined") return;
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const url = `${proto}//${location.host}/api/v2/sync/ws`;
    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        this.emit("synced");
        this.pingTimer = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send("ping");
          }
        }, 30_000);
      };

      ws.onmessage = (ev) => {
        if (ev.data === "pong") return;
        try {
          const msg = JSON.parse(String(ev.data)) as { t?: string; seq?: number; d?: string };
          if (msg.t === "dirty") {
            this.bc?.postMessage(msg);
            this.handleDirtySignal(msg.seq, msg.d);
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = (ev) => {
        this.cleanupTimers();
        this.ws = null;
        if (ev.code === 4001) return; // session revoked
      };

      ws.onerror = () => {
        this.closeSocket();
      };
    } catch {
      this.ws = null;
    }
  }

  private handleDirtySignal(seq?: number, domain?: string) {
    void Promise.resolve(this.onDirtyPull());
    this.emit("just_from_telegram", seq, domain);
    if (this.justTimer !== null) window.clearTimeout(this.justTimer);
    this.justTimer = window.setTimeout(() => {
      if (navigator.onLine) this.emit("synced");
    }, 2500);
  }

  private cleanupTimers() {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private closeSocket() {
    this.cleanupTimers();
    if (this.ws) {
      try {
        this.ws.close(1000, "client_idle");
      } catch {
        // already closed
      }
      this.ws = null;
    }
  }
}
