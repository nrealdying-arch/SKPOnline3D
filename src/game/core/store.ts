/** localStorage/sessionStorage ที่ไม่ทำให้เกมล้มเมื่อเบราว์เซอร์บล็อกหรือพื้นที่เต็ม (ตกไปเก็บในหน่วยความจำแทน) */
export class SafeStore {
  private mem = new Map<string, string>(); private real: Storage | null = null;
  constructor(get: () => Storage | undefined) { try { const s = get(); if (s) { s.setItem('skp-probe', '1'); s.removeItem('skp-probe'); this.real = s; } } catch { /* ถูกบล็อก หรือเต็ม */ try { this.real = get() ?? null; } catch { /* บล็อกทั้งหมด */ } } }
  getItem(k: string): string | null { if (this.mem.has(k)) return this.mem.get(k)!; try { return this.real?.getItem(k) ?? null; } catch { return null; } }
  /** คืน false ถ้าเขียนลงเครื่องไม่สำเร็จ ค่าจะอยู่แค่จนปิดหน้า */
  setItem(k: string, v: string): boolean { try { if (this.real) { this.real.setItem(k, v); this.mem.delete(k); return true; } } catch { /* เต็ม */ } this.mem.set(k, v); return false; }
  removeItem(k: string) { this.mem.delete(k); try { this.real?.removeItem(k); } catch { /* บล็อก */ } }
}
export const local = new SafeStore(() => globalThis.localStorage), session = new SafeStore(() => globalThis.sessionStorage);
