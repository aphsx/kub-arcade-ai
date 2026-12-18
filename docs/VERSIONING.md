# Game Versioning Policy (`vMAJOR.MINOR.PATCH (bBUILD)`)

ระบบเลขเวอร์ชันของ **Verdant Realms (KUB Arcade AI)** ใช้มาตรฐาน **SemVer + Automated Build Number** ซึ่งเป็นแนวทางหลักของเกม Early Access / Steam ที่อัปเดตถี่: แยก **Patch สำหรับผู้เล่น** ออกจาก **Build Number สำหรับไล่บั๊ก** ชัดเจน

---

## 1. โครงสร้างเลขเวอร์ชัน

รูปแบบที่แสดงบนหน้าจอ (มุมล่างขวา): **`v0.0.2 (b148)`**  
รูปแบบย่อ (Touch Mode): **`v0.0.2`**  
รูปแบบเต็มเมื่อกดคัดลอก: **`v0.0.2+b148.bbfc2fc`**

| ตำแหน่ง | ชื่อ | ค่าปัจจุบัน | ความหมายและเกณฑ์การขยับเลข |
|---|---|---|---|
| **1** | `MAJOR` | `0` | `0` = ช่วงพัฒนา (Pre-Release), `1` = เปิดตัว Public / Production บน KUB Mainnet `96` |
| **2** | `MINOR` | `0` | ระดับความพร้อม / Stage ใหญ่ (`0` = Pre-Alpha, `1` = Alpha, `2–8` = Beta, `9` = Demo RC) |
| **3** | `PATCH` | `2` | รอบ **Deploy / Release จริง** ให้คนเล่น (คนคุมเอง ขยับเฉพาะตอนปล่อยแพตช์จริง ไม่วิ่งตาม commit ยิบย่อย) |
| **4** | `bBUILD` | `b148` | Build Number วิ่งอัตโนมัติจาก CI/Git (`git rev-list --count HEAD`) ใช้ไล่บั๊กจาก screenshot อย่างเดียว |
| `+SHA` | `GIT_SHA` | `bbfc2fc` | Git short commit hash สำหรับไล่ย้อนดู commit ต้นทาง |

---

## 2. ควร / ไม่ควร (Do & Don't)

### ควรทำ (Should)
- **ควรแยก `PATCH` กับ `BUILD` ออกจากกัน:** `PATCH` ขยับเฉพาะตอนปล่อยแพตช์จริง (`0.0.2` → `0.0.3`), ส่วน `bBUILD` ปล่อยให้ CI/Git นับอัตโนมัติทุก build
- **ควรคง `MAJOR = 0` จนกว่าจะถึงวัน Demo / Production จริง:** ในวัฒนธรรมเกม `0.x.x` สื่อชัดเจนว่าอยู่ระหว่างพัฒนา อาจมีรีเซ็ต/ปรับสมดุลใหญ่
- **ควรตั้ง `VERSION_BUILD_FLOOR` ไว้กันเลขถอยหลัง:** บนบาง platform (เช่น Vercel shallow clone `depth=10`) `git rev-list --count` อาจได้เลขน้อยกว่าจริง การใช้ `Math.max(gitCount, VERSION_BUILD_FLOOR)` ช่วยให้เลขไม่ถอยหลัง
- **ควรแสดงแบบไม่บัง HUD และหลบ Touch Controls:** บน Desktop วางมุมล่างขวา (`bottom-2.5 right-3`) กดเพื่อคัดลอกเวอร์ชันเต็มได้; บน Touch Mode ย่อเป็น `v0.0.2` โปร่งแสงไม่ทับปุ่มโจมตี
- **ควรผูก Save Schema แยกต่างหาก:** ถ้าโครงสร้าง `localStorage` เปลี่ยน ให้ใช้คีย์ schema migration แยก อย่าผูกกับ `bBUILD` เพราะจะล้างเซฟผู้เล่นโดยไม่จำเป็น

### ไม่ควรทำ (Should Not)
- **ไม่ควรเอา Commit Count มาเป็นเลข Patch หลัก:** เพราะ commit ภายในวันหนึ่งมีหลายสิบรอบ (`wip`, `fix typo`, `refactor`) ซึ่งไม่ควรถูกนับเป็นแพตช์ผู้เล่น
- **ไม่ควรแก้ `bBUILD` ด้วยมือทุก commit:** จะเกิด merge conflict และลืมอัปเดตได้ง่าย
- **ไม่ควรเอาเลข Version หน้าเว็บไปผูกกับ Smart Contract / On-chain NFT:** Contract บน KUB Mainnet `96` (`VerdantRelicNFT`, `VerdantMarketplace`) เป็น immutable; ข้อมูล on-chain ไม่ควรขึ้นกับเลข patch ฝั่ง client
- **ไม่ควรทำ Popup Changelog เด้งบังหน้าจอทุก build ช่วง dev:** เพราะช่วงพัฒนาอัปเดตถี่มาก การเด้ง popup จะรบกวนการเทส — ใช้ป้ายมุมล่างขวา + tooltip ก็เพียงพอแล้ว

---

## 3. จุดแก้ไขในโค้ด

- Config หลัก: [version.ts](file:///c:/Users/aphis/Documents/GitHub/kub-arcade-ai/src/game/config/version.ts) (`VERSION_MAJOR`, `VERSION_MINOR`, `VERSION_PATCH`, `VERSION_BUILD_FLOOR`)
- Build injection: [next.config.ts](file:///c:/Users/aphis/Documents/GitHub/kub-arcade-ai/next.config.ts) (`NEXT_PUBLIC_APP_BUILD_PATCH`, `NEXT_PUBLIC_APP_GIT_SHA`)
- UI Component: [VersionBadge.tsx](file:///c:/Users/aphis/Documents/GitHub/kub-arcade-ai/src/components/game/VersionBadge.tsx) (แสดงใน [StartScreen.tsx](file:///c:/Users/aphis/Documents/GitHub/kub-arcade-ai/src/components/game/StartScreen.tsx) และ [GameHud.tsx](file:///c:/Users/aphis/Documents/GitHub/kub-arcade-ai/src/components/game/GameHud.tsx))
