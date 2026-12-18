# Game Versioning Policy (`vMAJOR.STAGE.MILESTONE.PATCH`)

ระบบเลขเวอร์ชันของ **Verdant Realms (KUB Arcade AI)** ออกแบบมาสำหรับโปรเจกต์ที่อัปเดตถี่มากช่วงก่อน Demo (เช่น 30–100+ commits ต่อวัน) โดยแยกให้เห็นชัดทั้งระดับความพร้อมของเกม รอบฟีเจอร์ และเลข patch ที่วิ่งอัตโนมัติตาม build

---

## 1. โครงสร้างเลขเวอร์ชัน

รูปแบบที่แสดงบนหน้าจอ (มุมล่างขวา): **`v0.0.2.148`**  
รูปแบบเต็มเมื่อชี้เมาส์หรือกดคัดลอก: **`v0.0.2.148+bbfc2fc`**

| ตำแหน่ง | ชื่อ | ค่าปัจจุบัน | ความหมายและเกณฑ์การขยับเลข |
|---|---|---|---|
| **1** | `MAJOR` | `0` | `0` = ช่วงพัฒนา (Pre-Release), `1` = เปิดตัว Public / Production บน KUB Mainnet `96` |
| **2** | `STAGE` | `0` | `0` = Pre-Alpha (ยังปั้นระบบหลักอีกยาว), `1` = Alpha (เล่นวนลูปครบ), `2–8` = Beta, `9` = Demo RC |
| **3** | `MILESTONE` | `2` | รอบสถาปัตยกรรม/ฟีเจอร์ใหญ่ภายใน Stage นั้น (`1` = Track A, `2` = Frontier 2.0 — ขยับได้เรื่อยๆ ไม่ต้องรีเซ็ต `PATCH`) |
| **4** | `PATCH` | `148+` | เลข build/commit สะสมจาก `git rev-list --count HEAD` (อัตโนมัติ ไม่ต้องแก้โค้ดทุก commit) |
| `+SHA` | `GIT_SHA` | `bbfc2fc` | Git short commit hash สำหรับไล่ย้อนดูว่า build ที่เปิดอยู่ตรงกับ commit ไหน |

---

## 2. ควร / ไม่ควร (Do & Don't)

### ควรทำ (Should)
- **ควรใช้ 4 หลัก (`0.0.x.y`) ช่วงปั้นเกมก่อน Demo:** เกมอัปเดตวันละหลายสิบรอบ เลข `0.0.x.y` จะเหลือเพดานยาว (`0.0.2` → `0.0.3` → ... → `0.1.0` Alpha → `0.9.0` Demo RC → `1.0.0.0`)
- **ควรให้ `PATCH` วิ่งอัตโนมัติจาก Git:** `next.config.ts` ดึง `git rev-list --count HEAD` และ `git rev-parse --short HEAD` ตอน build/dev ทำให้ไม่ต้องมานั่งแก้เลขไฟล์ทุก commit
- **ควรตั้ง `VERSION_PATCH_FLOOR` ไว้กันถอยหลัง:** บนบาง platform (เช่น Vercel shallow clone `depth=10`) `git rev-list --count` อาจได้เลขน้อยกว่าจริง การใช้ `Math.max(gitCount, VERSION_PATCH_FLOOR)` ช่วยให้เลขไม่ถอยหลัง (อัปเดต `VERSION_PATCH_FLOOR` ใน `src/game/config/version.ts` เป็นระยะเวลาถึง checkpoint ใหญ่)
- **ควรแสดงแบบไม่บัง HUD และหลบ Touch Controls:** บน Desktop วางมุมล่างขวา (`bottom-2.5 right-3`) กดเพื่อคัดลอกเวอร์ชันเต็มได้; บน Touch Mode ย่อเป็นตัวเล็กโปร่งแสงไม่ให้ทับปุ่มโจมตี
- **ควรผูก Save Schema แยกต่างหาก:** ถ้าโครงสร้าง `localStorage` เปลี่ยน ให้ใช้คีย์ schema migration แยก (เช่น `saveVersion`) อย่าเอาไปผูกกับเลข `PATCH` ที่วิ่งทุก commit เพราะจะล้างเซฟผู้เล่นโดยไม่จำเป็น

### ไม่ควรทำ (Should Not)
- **ไม่ควรขยับ `STAGE` หรือ `MAJOR` เร็วเกินจริง:** อย่าเพิ่งข้ามไป `0.2` หรือ `1.0` ถ้า core loop / content ยังไม่ครบตามเป้าหมายของ stage นั้น
- **ไม่ควรแก้เลข Patch ด้วยมือทุก commit:** จะทำให้เกิด merge conflict บ่อยและลืมอัปเดตเวลาแก้โค้ดเร็วๆ
- **ไม่ควรเอาเลข Version หน้าเว็บไปผูกกับ Smart Contract / On-chain NFT:** Contract บน KUB Mainnet `96` (`VerdantRelicNFT`, `VerdantMarketplace`) เป็น immutable; ข้อมูล on-chain ไม่ควรขึ้นกับเลข patch ฝั่ง client
- **ไม่ควรทำ Popup Changelog เด้งบังหน้าจอทุก build ช่วง dev:** เพราะช่วงพัฒนาอัปเดตถี่มาก การเด้ง popup จะรบกวนการเทส — ใช้ป้ายมุมล่างขวา + tooltip ก็เพียงพอแล้ว

---

## 3. จุดแก้ไขในโค้ด

- Config หลัก: [version.ts](file:///c:/Users/aphis/Documents/GitHub/kub-arcade-ai/src/game/config/version.ts) (`VERSION_MAJOR`, `VERSION_STAGE`, `VERSION_MILESTONE`, `VERSION_CODENAME`, `VERSION_PATCH_FLOOR`)
- Build injection: [next.config.ts](file:///c:/Users/aphis/Documents/GitHub/kub-arcade-ai/next.config.ts) (`NEXT_PUBLIC_APP_BUILD_PATCH`, `NEXT_PUBLIC_APP_GIT_SHA`)
- UI Component: [VersionBadge.tsx](file:///c:/Users/aphis/Documents/GitHub/kub-arcade-ai/src/components/game/VersionBadge.tsx) (แสดงใน [StartScreen.tsx](file:///c:/Users/aphis/Documents/GitHub/kub-arcade-ai/src/components/game/StartScreen.tsx) และ [GameHud.tsx](file:///c:/Users/aphis/Documents/GitHub/kub-arcade-ai/src/components/game/GameHud.tsx))
