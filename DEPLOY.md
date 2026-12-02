# เปิดเว็บออนไลน์บน Render

[Deploy ชุดนี้บน Render](https://render.com/deploy?repo=https://github.com/chesadaphonb-source/my-gacha-top-secret/tree/render-ready-20261202)

## วิธีที่ตั้งค่าไว้ให้แล้ว

1. เปิดลิงก์ Deploy ด้านบน แล้วลงชื่อเข้าใช้ Render ด้วยบัญชีของคุณ
2. ตรวจบริการ `forest-cosmic-wish` และแผน Free ในหน้าสรุป ไม่ต้องเพิ่มฐานข้อมูลหรือกรอก API_TOKEN
3. กด Deploy / Apply เพื่อเริ่มสร้างเว็บ รอจนสถานะเป็น Live
4. เปิด URL `https://…onrender.com` ที่ Render แสดง แล้วลอง Preview ก่อนใช้สุ่มจริง

ลิงก์ใช้สาขา `render-ready-20261202` ซึ่งรวมเว็บและภาพล่าสุดไว้ที่ราก repository โดยเก็บสาขา main เดิมไว้

Render อ่าน `render.yaml` ให้: Node.js 24, Singapore, Build `npm ci --omit=dev && npm test`, Start `npm start`, Health check `/__health`

หากสร้างผ่าน **New → Web Service** ให้เลือก repository `chesadaphonb-source/my-gacha-top-secret` สาขา `render-ready-20261202` และเว้น Root Directory ว่าง แล้วใช้คำสั่งด้านบน

## การตั้งค่าชีตหลังเปิดเว็บ

1. บน localhost กด **ประวัติ → สำรองกิจกรรม** ก่อนย้ายกิจกรรมเดิม
2. เปิดเว็บออนไลน์ กด **จัดกิจกรรม → ประวัติ → กู้คืน** แล้วเลือกไฟล์สำรอง หรือโหลดรายชื่อ CSV ใหม่
3. ไปแท็บ **เชื่อมต่อชีต** ใส่ Apps Script URL `/exec` และ API_TOKEN เดิม หากต้องการส่งผลเข้าชีต
4. ส่งผลที่ค้างเมื่อพร้อม ระบบยังตรวจคำยืนยันจาก Apps Script เพื่อป้องกันแถวซ้ำ

ข้อมูลยังอยู่ใน IndexedDB ของแต่ละเบราว์เซอร์และแต่ละโดเมน ไม่ใช่ฐานข้อมูลร่วมกัน ผู้เปิดคนละเครื่องจะไม่เห็นกิจกรรมของกันและกัน การกู้คืนไม่ย้าย PIN และ API_TOKEN อยู่ในหน่วยความจำ จึงต้องใส่ใหม่หลังรีเฟรช

## โดเมนและตัวส่งผล

- Render ส่ง `PORT` และ `RENDER_EXTERNAL_URL` มาให้ เซิร์ฟเวอร์อ่านอัตโนมัติและรับคำขอจากโดเมนนั้น
- หากเพิ่มโดเมนเอง ตั้ง `PUBLIC_ORIGIN=https://ชื่อโดเมนของคุณ` ใน Render Environment ด้วย โดยไม่ใส่ path, query หรือ wildcard โดเมน onrender.com เดิมยังใช้ได้
- HTTPS จบที่ reverse proxy ของ Render ภายในแอปใช้ HTTP ตามพอร์ตที่โฮสต์กำหนด ตัวตรวจ Origin ใช้โดเมนที่ตั้งไว้และไม่เชื่อค่า X-Forwarded-Host ที่ผู้ส่งปลอมมา
- PIN ใช้กันเผลอกดในเบราว์เซอร์ เป็นคนละส่วนกับคีย์ API_TOKEN ที่ Apps Script ใช้ตรวจรับผล

ห้ามใส่ API_TOKEN จริงใน GitHub, render.yaml หรือไฟล์ frontend

## ใช้บนเครื่องตามเดิม

ดับเบิลคลิก `start.cmd` หรือรัน `npm run start:local` เพื่อเปิด `http://localhost:4173` การเปิดแบบนี้ยังจำกัดการรับคำขอไว้บนเครื่องเดิม

หากต้องการทดสอบโหมดออนไลน์บน PowerShell ในเครื่อง:

```powershell
$env:PUBLIC_ORIGIN = 'https://your-event.example.com'
$env:PORT = '10000'
npm.cmd start
```

นี่เป็นการทดสอบเซิร์ฟเวอร์เท่านั้น ไม่ได้สร้างโดเมนหรือ HTTPS ให้เครื่อง การส่งชีตต้องเปิดผ่าน origin ที่ตั้งไว้จริง

## ข้อจำกัดแผน Free

แผน Free อาจพักบริการเมื่อไม่มีการใช้งาน และการเปิดครั้งถัดไปอาจต้องรอเริ่มเซิร์ฟเวอร์ ควรเปิดและตรวจหน้าเว็บก่อนเริ่มงาน ข้อมูลกิจกรรมของแอปอยู่ในเบราว์เซอร์ จึงไม่พึ่งไฟล์ชั่วคราวของโฮสต์

อ้างอิง: [Web Services](https://render.com/docs/web-services), [Default Environment Variables](https://render.com/docs/environment-variables), [Deploy to Render](https://render.com/docs/deploy-to-render), [Free instances](https://render.com/docs/free)
