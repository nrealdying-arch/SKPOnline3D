# SKP Online 3D

เกมออนไลน์ 3D บนเว็บ ใช้แผนที่โรงเรียน SKP สกุลเงินในเกมคือ SKP Coin (`SKP_COIN`)

## โครงสร้าง

| โฟลเดอร์ | หน้าที่ |
| --- | --- |
| `src/game/` | หน้าเว็บเกม (Three.js + Vite) build ไปที่ `dist/` แล้วขึ้น GitHub Pages |
| `tests/` | เทสฝั่งหน้าเว็บ (Vitest) |
| `shared/` | type และตัวตรวจข้อมูลที่ใช้ร่วมกัน ห้าม import แพ็กเกจ npm |
| `server/` | เซิร์ฟเวอร์เกม มี `package.json` แยก ไม่ขึ้น GitHub Pages |
| `scripts/` | ตรวจ secret, ตรวจไฟล์ก่อนเผยแพร่ และนำโค้ดเกมเข้า repo |

ตอนนี้ `src/game/` เป็นเกมเฟส 1 (เล่นคนเดียว) และ `server/` มีเฉพาะ ledger ของตลาดกลางแบบเก็บในหน่วยความจำ
ยังไม่มีเซิร์ฟเวอร์ WebSocket, ปาร์ตี้, กิลด์, แชท หรือระบบกันโกงอื่นนอกจาก rate limit ของการซื้อ

## รันในเครื่อง

ต้องใช้ Node.js 22.12 ขึ้นไป (CI ใช้ 24)

```powershell
npm ci
npm --prefix server ci
Copy-Item .env.example .env
npm run dev
```

เปิด http://localhost:5173 ถ้าจะลองจากมือถือในวง LAN เดียวกันให้ใช้ `npm run dev:lan`

ถ้ายังไม่มีเซิร์ฟเวอร์ ให้เว้น `VITE_WS_URL` และ `VITE_API_URL` ใน `.env` ว่างไว้

## ตรวจก่อน push

```powershell
npm test
npm run build
npm run check:pages
npm run check:secrets
npm --prefix server run typecheck
npm run test:server
```

## นำโค้ดเกมจาก skpmap เข้ามา

```powershell
npm run import:game
```

อ่านจาก `../skpmap` (หรือระบุ path ต่อท้าย `--`) แล้วแทนที่ `src/game/` และ `tests/` ทั้งโฟลเดอร์
จึงควร commit งานที่ค้างก่อนรัน โฟลเดอร์ต้นทางไม่ถูกแก้ไข

## Deploy หน้าเว็บ

ทุกครั้งที่ push ขึ้น `main` จะ build และเผยแพร่ที่ https://nrealdying-arch.github.io/SKPOnline3D/

ตั้งค่าใน GitHub ครั้งแรก:

1. Settings → Pages → Build and deployment → Source: **GitHub Actions**
2. เมื่อมีโฮสต์ของเซิร์ฟเวอร์แล้ว: Settings → Secrets and variables → Actions → **Variables**
   - `VITE_WS_URL` เช่น `wss://game.example.com`
   - `VITE_API_URL` เช่น `https://game.example.com`

ค่า `VITE_*` ทุกตัวจะอยู่ในหน้าเว็บที่ใครก็อ่านได้ จึงห้ามใส่ secret
ถ้าไม่ตั้งค่า หน้าเว็บจะไม่มีที่อยู่เซิร์ฟเวอร์ (ไม่ชี้ไป localhost) ถ้าตั้งเป็น `ws://`, `http://` หรือ localhost การ deploy จะหยุด

## Deploy เซิร์ฟเวอร์

GitHub Pages รันเซิร์ฟเวอร์ไม่ได้ ต้องใช้โฮสต์แยก และต้องส่ง `server/`, `shared/` และ `src/game/` ไปด้วยกันโดยคงตำแหน่งเดิม
เพราะเซิร์ฟเวอร์จะใช้กฎเกมและแผนที่จาก `src/game/` ร่วมกับหน้าเว็บ
เก็บ DB key และ secret ในระบบ environment ของโฮสต์นั้น ตัวอย่างชื่อค่าอยู่ใน `server/.env.example`

ก่อนใช้ฐานข้อมูลจริง ให้เปลี่ยน lock ในหน่วยความจำของ ledger เป็น transaction พร้อม `FOR UPDATE`
และ unique constraint บน `(buyer_id, idempotency_key)`
