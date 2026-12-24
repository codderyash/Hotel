/** Local LAN WebSocket client with automatic exponential-backoff reconnection. */

export interface WsMessage {
  event: string;
  data: Record<string, unknown>;
}

export function buildWsUrl(path: string): string {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}${path}`;
}

export class ReconnectingWebSocket {
  private url: string;
  private socket: WebSocket | null = null;
  private closedByUser = false;
  private retryMs = 1500;
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private onMessage: (msg: WsMessage) => void;
  private onStatus?: (connected: boolean) => void;

  constructor(
    path: string,
    onMessage: (msg: WsMessage) => void,
    onStatus?: (connected: boolean) => void
  ) {
    this.url = buildWsUrl(path);
    this.onMessage = onMessage;
    this.onStatus = onStatus;
    this.connect();
  }

  private connect() {
    if (this.closedByUser) return;
    try {
      this.socket = new WebSocket(this.url);
    } catch {
      this.scheduleReconnect();
      return;
    }

    this.socket.onopen = () => {
      this.retryMs = 1500;
      this.onStatus?.(true);
      this.pingTimer = window.setInterval(() => {
        if (this.socket?.readyState === WebSocket.OPEN) {
          this.socket.send("ping");
        }
      }, 25000);
    };

    this.socket.onmessage = (ev) => {
      try {
        const parsed = JSON.parse(ev.data) as WsMessage;
        if (parsed.event !== "pong") {
          this.onMessage(parsed);
        }
      } catch {
        // Ignore non-JSON heartbeat payloads
      }
    };

    this.socket.onclose = () => {
      this.onStatus?.(false);
      this.clearPing();
      this.scheduleReconnect();
    };

    this.socket.onerror = () => {
      this.socket?.close();
    };
  }

  private clearPing() {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private scheduleReconnect() {
    if (this.closedByUser) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.retryMs = Math.min(this.retryMs * 1.5, 10000);
      this.connect();
    }, this.retryMs);
  }

  close() {
    this.closedByUser = true;
    this.clearPing();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
    }
    this.socket?.close();
  }
}
