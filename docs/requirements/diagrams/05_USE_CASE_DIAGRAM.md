# 05 · Use Case Diagram (แผนภาพยูสเคส)

> แผนภาพรวมของ Use Case 26 ข้อ (ไม่รวม UC-16 ที่อยู่นอกขอบเขต)ใน [03_USE_CASES.md](../03_USE_CASES.md) · ผู้ใช้ 5 บทบาท + ระบบภายนอก 2 ระบบ
> ปรับปรุงล่าสุด: 28 ธ.ค. 2569 — เพิ่ม UC-24 – UC-27 · อาจารย์ประจำวิชาร่วมใน UC-10 · ตัด UC-16 ลงทะเบียนอบรม / สแกน QR (ไม่อยู่ในขอบเขต · OI-02)
> ไฟล์ที่แก้ไขและ Export เป็นรูปได้: [use_case_diagram.drawio](use_case_diagram.drawio)
> อาจารย์นิเทศก์อยู่ในระบบ Co-op กลาง จึงไม่มีบทบาทในระบบนี้ (ไม่ใส่ในแผนภาพ)

## แผนภาพ

```mermaid
flowchart LR
    STU["👤 นิสิต<br/>(Student)"]
    ADV["👤 อาจารย์ที่ปรึกษา<br/>(Advisor)"]

    subgraph SYS["ระบบติดตามการฝึกงาน คณะ ICT (ICT Internship Tracking System)"]
        direction TB
        UC00(["เข้าสู่ระบบ<br/>(Login)"])
        UC25(["UC-25 ปฏิทินฝึกงานและคู่มือ · ทุกบทบาท<br/>(Calendar & Guide)"])
        subgraph G1["1. เตรียมความพร้อม (Preparation)"]
            UC01(["UC-01 อัปโหลด/แก้ไข CV<br/>(Upload CV)"])
            UC03(["UC-03 บันทึกชั่วโมงอบรม<br/>(Record Training Hours)"])
            UC02(["UC-02 คอมเมนต์ CV (ไม่ต้องอนุมัติ)<br/>(Comment on CV)"])
            UC04(["UC-04 อนุมัติชั่วโมงอบรม<br/>(Approve Training Hours)"])
            UC24(["UC-24 ตรวจโครงสร้างหลักสูตร UP23<br/>(Curriculum Check)"])
        end
        subgraph G2["2. ตั้งค่ารุ่น/รอบ และผู้ใช้ (Setup)"]
            UC15(["UC-15 นำเข้ารายชื่อนิสิต/กำหนดที่ปรึกษา<br/>(Import Students)"])
            UC05(["UC-05 สร้างรุ่นและเปิด/ปิดรอบออกฝึก<br/>(Manage Cohorts & Windows)"])
            UC05X(["เปิดต่อพิเศษ<br/>(Extend Window)"])
            UC17(["UC-17 จัดการ/นำเข้าข้อมูลบริษัท<br/>(Manage Companies)"])
            UC23(["UC-23 เปิดให้แก้ชื่อ-สกุล / GPAX<br/>(Unlock Profile Edit)"])
        end
        subgraph G3["3. Checklist สถานประกอบการ (Checklist)"]
            UC06(["UC-06 ยื่น Checklist ได้หลายบริษัท<br/>(Submit Checklist)"])
            UC06X(["เลือกบริษัทที่ยื่นจริง 1 แห่ง<br/>(Choose Company)"])
            UC06I(["ผูกรอบออกฝึกอัตโนมัติ<br/>(Auto-assign Window)"])
            UC07(["UC-07 อนุมัติ/ตีกลับ Checklist<br/>(Review Checklist)"])
            UC07X(["ตรวจบริษัทใหม่ / จังหวัดใหม่<br/>(Review New Company)"])
            UC26(["UC-26 บริษัทที่ควรพิจารณา<br/>(Company Advisory List)"])
            UC27(["UC-27 กรอกแทนนิสิตที่เลยกำหนด<br/>(Fill on Behalf)"])
            UC22(["UC-22 แบบฟอร์มเลือกสถานประกอบการแยกตามสาขา<br/>(Checklist Forms)"])
        end
        subgraph G4["4. เอกสารราชการ (Official Documents)"]
            UC08(["UC-08 ออกหนังสือขอความอนุเคราะห์<br/>(Issue Request Letter)"])
            UC09(["UC-09 อัปโหลดแบบตอบรับ<br/>(Upload Acceptance Form)"])
            UC10(["UC-10 ตรวจ / บันทึก / ยืนยันแบบตอบรับ<br/>(Verify Acceptance Form)"])
            UC10I(["วิเคราะห์แบบตอบรับอัตโนมัติ<br/>(OMR)"])
            UC11(["UC-11 ออกหนังสือส่งตัว<br/>(Issue Dispatch Letter)"])
        end
        subgraph G5["5. รอบที่ 2 / ติดตาม / ส่งต่อ (Round 2, Monitoring, Export)"]
            UC12(["UC-12 ฝึกงานรอบที่ 2 / ตกค้าง<br/>(Round 2 / Retest)"])
            UC13(["UC-13 ติดตามผ่าน Dashboard (*)<br/>(Monitor Dashboard)"])
            UC13X(["เทียบกับทะเบียน REG<br/>(Compare with REG)"])
            UC18(["UC-18 เรียกตัวกลับ / ยุติการฝึก (*)<br/>(Recall / Terminate)"])
            UC14(["UC-14 Export Co-op 01 (*)<br/>(Export to Co-op System)"])
        end
        subgraph G6["6. สหกิจศึกษา (Co-operative Education)"]
            UC19(["UC-19 ประกาศรับนิสิตสหกิจศึกษา<br/>(Co-op Postings)"])
            UC19X(["นำเข้าประกาศจาก Excel<br/>(Import Postings)"])
            UC20(["UC-20 สมัครสหกิจ / พิจารณาผล<br/>(Co-op Application)"])
            UC20I(["ดาวน์โหลดใบสมัคร PDF รวม<br/>(Merged PDF)"])
            UC21(["UC-21 ยกเลิกใบสมัคร / เอกสารหลังผ่าน<br/>(Cancel / Post-acceptance Docs)"])
        end
    end

    ADM["👤 อาจารย์ประจำวิชา<br/>(Course Admin)"]
    STF["👤 เจ้าหน้าที่ฝ่ายฝึกงาน<br/>(Staff)"]
    PM["👤 ผู้บริหาร (PM) (*)<br/>(Executive)"]
    MS["«system»<br/>Microsoft Entra ID"]
    COOP["«system»<br/>ระบบ Co-op กลาง"]

    STU --- UC01 & UC03 & UC24 & UC23 & UC06 & UC09 & UC12 & UC13 & UC18 & UC19 & UC20 & UC21
    ADV --- UC02 & UC24 & UC07 & UC26 & UC10 & UC13 & UC21
    UC02 & UC04 & UC15 & UC23 & UC26 & UC10 & UC12 & UC13 --- ADM
    UC15 & UC05 & UC17 & UC26 & UC22 & UC27 & UC08 & UC10 & UC11 & UC12 & UC18 & UC13 & UC14 & UC19 & UC20 & UC21 --- STF
    UC13 -.- PM
    UC00 --- MS
    UC14 --- COOP

    UC06 -. "«include»" .-> UC06I
    UC06X -. "«extend»" .-> UC06
    UC07X -. "«extend»" .-> UC07
    UC13X -. "«extend»" .-> UC13
    UC10 -. "«include»" .-> UC10I
    UC05X -. "«extend»" .-> UC05
    UC19X -. "«extend»" .-> UC19
    UC20 -. "«include»" .-> UC20I

    classDef actor fill:#dae8fc,stroke:#6c8ebf,font-weight:bold
    classDef ext fill:#f5f5f5,stroke:#666666
    classDef red fill:#f8cecc,stroke:#b85450,stroke-width:2px
    classDef sub fill:#f5f5f5,stroke:#999999
    class STU,ADV,ADM,STF,PM actor
    class MS,COOP ext
    class UC13,UC14,UC18 red
    class UC05X,UC06I,UC06X,UC07X,UC10I,UC13X,UC19X,UC20I sub
```

> **หมายเหตุ:** บน GitHub แผนภาพนี้จัดวางอัตโนมัติ เส้นอาจตัดกันบ้าง — ฉบับจัดวางสวยสำหรับสไลด์/เล่ม ให้ใช้ไฟล์ `.drawio` (สีเส้นแยกตามผู้ใช้)

## วิธีอ่าน

| สัญลักษณ์ | ความหมาย |
|---|---|
| 👤 รูปคน | ผู้ใช้ (Actor) |
| «system» | ระบบภายนอกที่เชื่อมต่อ |
| วงรี | Use Case (สิ่งที่ผู้ใช้ทำในระบบ) |
| เส้นทึบ | ผู้ใช้ทำ Use Case นั้นได้ |
| เส้นประ «include» | Use Case หลักเรียก Use Case ย่อยทุกครั้ง |
| เส้นประ «extend» | Use Case เสริมที่เกิดขึ้นเฉพาะบางกรณี |
| กรอบแดง (*) | ยังต้องเคาะในที่ประชุม — ดู [04_OPEN_ISSUES.md](../04_OPEN_ISSUES.md) |

## ผู้ใช้กับ Use Case (สรุป)

| ผู้ใช้ | Use Case |
|---|---|
| นิสิต | UC-01, 03, 06, 09, 12, 13, 18, 19, 20, 21, 23, 24, 25 |
| อาจารย์ที่ปรึกษา | UC-02 (คอมเมนต์ CV), 07, 10, 13, 21 (ดูสถานะสหกิจ), 24, 25, 26 — ชั่วโมงอบรมดูได้อย่างเดียว |
| อาจารย์ประจำวิชา | UC-02, 04, 10 (บันทึกผลที่บริษัทส่งมาโดยตรง), 12, 13, 15 (กำหนดที่ปรึกษา), 23, 25, 26 (รุ่น/รอบออกฝึก และแบบฟอร์มแยกสาขา: ดูได้อย่างเดียว — เป็นหน้าที่เจ้าหน้าที่) |
| เจ้าหน้าที่ฝ่ายฝึกงาน | UC-05, 08, 10, 11, 12, 13, 14, 15 (นำเข้ารายชื่อ), 17, 18, 19, 20, 21, 22, 25, 26, 27 (CV: ดูได้อย่างเดียว) |
| ผู้บริหาร (\*) | UC-13 |
| Microsoft Entra ID | เข้าสู่ระบบ |
| ระบบ Co-op กลาง | UC-14 |
