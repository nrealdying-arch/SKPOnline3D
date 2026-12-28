import type { ClientMsg, ServerMsg } from '../../../shared/protocol/index.ts';
/** ท่อรับส่งข้อความ: เปลี่ยนไปใช้ Colyseus/WebTransport ได้โดยเขียนตัวใหม่ที่มีหน้าตาเดียวกัน */
export interface TransportAdapter {
  onMessage: (m: ServerMsg) => void; onClose: (code: number, why: string) => void;
  connect(): Promise<void>; send(m: ClientMsg): boolean; close(): void;
}
export class WebSocketTransport implements TransportAdapter {
  onMessage: (m: ServerMsg) => void = () => {}; onClose: (code: number, why: string) => void = () => {}; private ws: WebSocket | null = null; private url: string;
  constructor(url: string) { this.url = url; }
  connect() {
    this.close(); const ws = this.ws = new WebSocket(this.url);
    return new Promise<void>((ok, no) => {
      const late = setTimeout(() => { ws.close(); no(new Error('timeout')); }, 6000);
      ws.onopen = () => { clearTimeout(late); ok(); }; ws.onerror = () => { clearTimeout(late); no(new Error('connect')); };
      ws.onmessage = e => { if (this.ws !== ws) return; let m: ServerMsg; try { m = JSON.parse(String(e.data)); } catch { return; } this.onMessage(m); };
      ws.onclose = e => { clearTimeout(late); no(new Error('closed')); if (this.ws === ws) { this.ws = null; this.onClose(e.code, e.reason); } };
    });
  }
  send(m: ClientMsg) { if (this.ws?.readyState !== WebSocket.OPEN) return false; this.ws.send(JSON.stringify(m)); return true; }
  close() { const w = this.ws; this.ws = null; w?.close(); }
}
