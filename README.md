# SKP Online 3D

เกมออนไลน์ 3D บนเว็บ ใช้แผนที่โรงเรียน SKP สกุลเงินในเกมคือ SKP Coin (`SKP_COIN`)

## โครงสร้าง

| โฟลเดอร์ | หน้าที่ |
| --- | --- |
| `src/game/` | หน้าเว็บเกม (Three.js + Vite) build ไปที่ `dist/` แล้วขึ้น GitHub Pages |
| `tests/` | เทสฝั่งหน้าเว็บ (Vitest) |
| `shared/` | type และตัวตรวจข้อมูลที่ใช้ร่วมกัน ห้าม import แพ็กเกจ npm |
| `server/` | เซิร์ฟเวอร์เกม มี `package.json` แยก ไม่ขึ้น GitHub Pages |
| `scripts/` | ตรวจ secret และตรวจไฟล์ก่อนเผยแพร่ |

เกมครบ 3 เฟส: เล่นคนเดียวแบบออฟไลน์ได้ และเล่นออนไลน์ได้เมื่อตั้งที่อยู่เซิร์ฟเวอร์
ตัวละครออฟไลน์กับออนไลน์แยกกัน เซฟในเครื่องไม่ถูกส่งขึ้นเซิร์ฟเวอร์

## รันในเครื่อง

ต้องใช้ Node.js 22.13 ขึ้นไป (CI ใช้ 24)

```powershell
npm ci
npm --prefix server ci
Copy-Item .env.example .env
```

เปิดสองหน้าต่าง หน้าต่างแรกรันเซิร์ฟเวอร์:

```powershell
npm --prefix server start
```

หน้าต่างที่สองรันหน้าเว็บ:

```powershell
npm run dev
```

เปิด http://localhost:5173 ถ้าจะลองจากมือถือในวง LAN เดียวกันให้ใช้ `npm run dev:lan`
แล้วเปลี่ยน localhost ใน `.env` เป็น IP ของเครื่อง และเพิ่ม `http://<IP>:5173` ใน `ALLOWED_ORIGINS` ของ `server/.env`

ถ้าเซิร์ฟเวอร์ปิดอยู่ เกมจะเข้าโหมดออฟไลน์พร้อมปุ่มลองใหม่ ถ้าไม่ต้องการออนไลน์เลย ให้เว้น `VITE_WS_URL` และ `VITE_API_URL` ใน `.env` ว่างไว้

## ตรวจก่อน push

```powershell
npm test
npm run build
npm run check:pages
npm run check:secrets
npm --prefix server run typecheck
npm run test:server
```

## อะไรอยู่ฝั่งไหน

เซิร์ฟเวอร์ตัดสิน: ตำแหน่ง, ดาเมจ, คูลดาวน์, EXP, ของดรอป, เงิน, ไอเทม, ตีบวก, หลอม, คลัง, ตลาด, ปาร์ตี้, กิลด์, แชท
หน้าเว็บส่งเฉพาะปุ่มที่กดกับทิศที่เดิน และทำนายการเดินของตัวเองเพื่อให้ลื่น

ฟาร์มอัตโนมัติในเกมส่งคำสั่งแบบเดียวกับคนเล่นและติดกฎเดียวกันทุกข้อ จึงไม่ได้เปรียบเรื่องความเร็วหรือดาเมจ

## เมื่อหน้าโหลดมีปัญหา

หน้าโหลดจะบอกสาเหตุพร้อมปุ่มลองใหม่ ข้อความเล็กด้านล่างขึ้นต้นด้วยรหัส:

| รหัส | ความหมาย |
| --- | --- |
| `webgl` | เบราว์เซอร์เปิดภาพ 3D ไม่ได้ |
| `lost` | การ์ดจอหยุดทำงานระหว่างเล่น |
| `net` | เน็ตขาดหรือไม่มีข้อมูลเข้ามา 10 วินาที ครบ 3 ครั้ง |
| `missing` | ไม่พบไฟล์เกม (มักเกิดระหว่าง deploy) |
| `data` | ไฟล์แผนที่เสีย |
| `old` | เบราว์เซอร์เก่าเกินไป |
| `crash` | ข้อผิดพลาดในโค้ดเกม |

โหมดออฟไลน์บันทึกได้ทีละแท็บ แท็บที่เปิดล่าสุดเป็นเจ้าของเซฟ

## ดูแลตลาดกลาง

ตั้ง `ADMIN_TOKEN` บนโฮสต์ก่อน แล้วสลับโหมดได้โดยเกมไม่หยุด (`open`, `readonly`, `closed`):

```powershell
Invoke-RestMethod -Method Post "$env:API/admin/market" -Headers @{ Authorization = "Bearer $env:ADMIN_TOKEN" } -Body (ConvertTo-Json @{ mode = "readonly" })
```

ดูบันทึกย้อนหลังได้ที่ `GET /admin/audit?limit=100` และดูจำนวนคนกับเวลาต่อรอบของเซิร์ฟเวอร์ที่ `GET /api/status`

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

รันเซิร์ฟเวอร์ได้ครั้งละหนึ่ง process เท่านั้น เพราะโลกเกมและล็อกของตลาดอยู่ในหน่วยความจำ ข้อมูลถาวรอยู่ในไฟล์ SQLite ที่ `DB_PATH`
โฮสต์จึงต้องมีดิสก์ถาวร ต้องสำรองไฟล์นี้เป็นประจำ และต้องมี HTTPS/WSS อยู่ด้านหน้า
ถ้าจะขยายเป็นหลาย process ต้องย้ายไปฐานข้อมูลกลางที่ใช้ `FOR UPDATE` และ unique constraint บน `(buyer_id, idempotency_key)`

ก่อนเปิดจริง:

- [ ] ตั้ง `ALLOWED_ORIGINS` เป็นที่อยู่หน้าเว็บจริง และ `TRUST_PROXY=1` เฉพาะเมื่ออยู่หลัง proxy
- [ ] ตั้ง `ADMIN_TOKEN` แบบสุ่มยาว และทดลองสลับตลาดเป็น `readonly`
- [ ] `ALLOW_TEST_JOB` ต้องเป็น 0
- [ ] ทดลองกู้คืนฐานข้อมูลจากไฟล์สำรอง
- [ ] เปิดล็อกอิน Google/Apple ก่อนให้คนเล่นจริงจัง เพราะบัญชี Guest หายเมื่อล้างข้อมูลเบราว์เซอร์
- [ ] ทดสอบบนมือถือจริงผ่านเน็ตมือถือ
