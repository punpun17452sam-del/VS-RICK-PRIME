# Rick Prime Fight - Multiplayer Server

## วิธีขึ้น Server บน Render.com (ฟรี)

### ขั้นตอนที่ 1: อัปโหลดโฟลเดอร์นี้ขึ้น GitHub
1. ไปที่ github.com → กด **New repository**
2. ตั้งชื่อ เช่น `rick-prime-server` → กด **Create repository**
3. อัปโหลดไฟล์ทั้งหมดในโฟลเดอร์นี้ (`server.js`, `package.json`, `.gitignore`, `README.md`)
   - ใช้ปุ่ม **Add file → Upload files** บนหน้าเว็บ GitHub ลากไฟล์ใส่ได้เลย ไม่ต้องใช้คำสั่ง git ก็ได้

### ขั้นตอนที่ 2: Deploy บน Render
1. ไปที่ render.com → ล็อกอินด้วย GitHub
2. กด **New +** → **Web Service**
3. เลือก repo `rick-prime-server` ที่เพิ่งสร้าง
4. ตั้งค่า:
   - **Name**: ตั้งชื่ออะไรก็ได้ เช่น `rick-prime-server`
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Instance Type**: เลือก **Free**
5. กด **Create Web Service**
6. รอ 2-3 นาทีจน status ขึ้น "Live" (สีเขียว)
7. จะได้ URL ประมาณ `https://rick-prime-server-xxxx.onrender.com` — **คัดลอก URL นี้ไว้**

> หมายเหตุ: Free tier ของ Render จะ "หลับ" ถ้าไม่มีคนเข้าใช้เกิน 15 นาที พอมีคนเข้าใหม่มันจะปลุกตัวเองขึ้นมา (ใช้เวลาประมาณ 30-50 วินาทีแรก) เป็นเรื่องปกติของแผนฟรี

### ขั้นตอนที่ 3: เอา URL ไปใส่ในไฟล์เกม
เอา URL จากขั้นตอนที่ 2 ไปใส่ในไฟล์ `rick_prime_fight_EDITED-2.html` ตรงบรรทัดที่ระบุ `SERVER_URL` (Claude จะช่วยแก้ให้ในขั้นต่อไป)

---

หลังทำเสร็จแล้ว กลับมาบอกในแชทว่า "deploy เสร็จแล้ว URL คือ ..." แล้วผมจะแก้ไฟล์เกมให้เชื่อมกับ server นี้ต่อ
