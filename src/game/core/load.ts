export type BootCode = 'webgl' | 'lost' | 'net' | 'missing' | 'data' | 'old' | 'crash';
/** ข้อผิดพลาดที่บอกผู้เล่นได้ว่าเกิดจากอะไร */
export class BootError extends Error { code: BootCode; constructor(code: BootCode, detail: string) { super(detail); this.code = code; } }
export interface LoadOpts { stall?: number; tries?: number; wait?: number; onRetry?: (n: number, of: number) => void; fetcher?: typeof fetch }
/** โหลดไฟล์แบบไม่มีทางค้าง: ตัดเมื่อไม่มีข้อมูลเข้ามาเกิน stall มิลลิวินาที (เน็ตช้าแต่ยังไหลอยู่ไม่โดนตัด) แล้วลองใหม่ */
export async function loadBytes(url: string, o: LoadOpts = {}): Promise<ArrayBuffer> {
  const { stall = 10_000, tries = 3, wait = 600 } = o; let last = new BootError('net', url);
  for (let n = 1; n <= tries; n++) {
    if (n > 1) { o.onRetry?.(n, tries); await new Promise(r => setTimeout(r, wait * (n - 1))); }
    const ctl = new AbortController(); let timer: ReturnType<typeof setTimeout> | undefined; const feed = () => { clearTimeout(timer); timer = setTimeout(() => ctl.abort(), stall); };
    try {
      feed(); const r = await (o.fetcher ?? fetch)(url, { signal: ctl.signal }); if (!r.ok) throw new BootError(r.status === 404 ? 'missing' : 'net', `${r.status} ${url}`);
      if (!r.body) return await r.arrayBuffer(); const rd = r.body.getReader(), parts: Uint8Array[] = []; let size = 0;
      for (;;) { feed(); const { done, value } = await rd.read(); if (done) break; parts.push(value); size += value.length; }
      const out = new Uint8Array(size); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out.buffer;
    } catch (e) { last = e instanceof BootError ? e : new BootError('net', `${ctl.signal.aborted ? 'timeout' : (e as Error).message} ${url}`); } finally { clearTimeout(timer); }
  }
  throw last;
}
