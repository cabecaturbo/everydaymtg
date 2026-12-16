import type { ClientMessage, ServerMessage, TableTransport, TransportStatus } from "@everyday/protocol";

/**
 * Talks to the real table server. Reconnects with back-off; on reconnect the
 * server sends a fresh snapshot and any decision still waiting, so nothing is
 * lost if the connection drops mid-game.
 */
export class WebSocketTransport implements TableTransport {
  private socket: WebSocket | null = null;
  private listeners = new Set<(m: ServerMessage) => void>();
  private statusListeners = new Set<(s: TransportStatus) => void>();
  private outbox: ClientMessage[] = [];
  private attempts = 0;
  private closedByUser = false;
  private pingTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly url: string,
    private readonly joinMessage: Extract<ClientMessage, { type: "join" }>,
  ) {}

  connect() {
    this.closedByUser = false;
    this.setStatus(this.attempts === 0 ? "connecting" : "reconnecting");
    const socket = new WebSocket(this.url);
    this.socket = socket;

    socket.addEventListener("open", () => {
      this.attempts = 0;
      this.setStatus("open");
      socket.send(JSON.stringify(this.joinMessage));
      for (const message of this.outbox.splice(0)) socket.send(JSON.stringify(message));
      this.pingTimer = setInterval(() => this.send({ type: "ping", clientTime: Date.now() }), 15000);
    });

    socket.addEventListener("message", (event) => {
      let message: ServerMessage;
      try {
        message = JSON.parse(String(event.data)) as ServerMessage;
      } catch {
        return;
      }
      for (const listener of this.listeners) listener(message);
    });

    socket.addEventListener("close", () => {
      if (this.pingTimer) clearInterval(this.pingTimer);
      if (this.closedByUser) {
        this.setStatus("closed");
        return;
      }
      this.attempts++;
      this.setStatus("reconnecting");
      const delay = Math.min(10000, 500 * 2 ** Math.min(this.attempts, 5));
      setTimeout(() => this.connect(), delay);
    });
  }

  send(message: ClientMessage) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
    else if (message.type !== "ping") this.outbox.push(message);
  }

  onMessage(listener: (m: ServerMessage) => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  onStatus(listener: (s: TransportStatus) => void) {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  close() {
    this.closedByUser = true;
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.socket?.close();
  }

  private setStatus(status: TransportStatus) {
    for (const l of this.statusListeners) l(status);
  }
}
