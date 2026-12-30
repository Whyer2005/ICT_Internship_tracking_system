import { Request, Response, NextFunction } from "express";
import prisma from "../db";
import { advisedBy } from "../utils/studentAdvisors";

// Middleware: ตรวจสิทธิ์ว่าเป็นอาจารย์ประจำวิชา (Course Admin), เจ้าหน้าที่ (Staff) หรือ Super Admin
export async function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.session || !req.session.user) {
    return res.redirect("/login");
  }

  try {
    const dbUser = await prisma.user.findUnique({
      where: { id: req.session.user.id },
      include: { staff: true },
    });

    if (!dbUser) {
      return res.status(401).json({ success: false, message: "ไม่พบข้อมูลผู้ใช้" });
    }

    let staff = dbUser.staff;
    const role = dbUser.role;

    if (!staff && role !== "STUDENT") {
      staff = await prisma.staff.create({
        data: {
          userId: dbUser.id,
          name: dbUser.username || dbUser.email,
          isCourseAdmin: role === "ADMIN",
          isAdvisor: role === "ADVISOR",
          isStaff: role === "STAFF",
          isSupervisor: false,
        },
      });
    }

    const isAdvisor = Boolean(staff?.isAdvisor || role === "ADVISOR");
    const isCourseAdmin = Boolean(staff?.isCourseAdmin || role === "ADMIN");
    const isSupervisor = Boolean(staff?.isSupervisor);
    const isStaff = Boolean(staff?.isStaff || role === "STAFF");

    req.session.user.role = role;
    req.session.user.isAdvisor = isAdvisor;
    req.session.user.isCourseAdmin = isCourseAdmin;
    req.session.user.isSupervisor = isSupervisor;
    req.session.user.isStaff = isStaff;
    req.session.user.department = staff?.department || null;
    if (dbUser.username) req.session.user.username = dbUser.username;

    if (staff) {
      req.staff = staff;
    }

    // อนุญาตให้อาจารย์ที่ปรึกษา (isAdvisor / ADVISOR) หรืออาจารย์นิเทศก์ (isSupervisor):
    // 1. เข้าดู Profile นิสิตได้ (GET /students/:studentId)
    // 2. ตรวจและตั้งสถานะอนุมัติข้อมูลบริษัทที่เข้าฝึกงานของนิสิตได้ (PUT /students/:studentId/placement-status)
    // ผู้ดูแลที่เห็นนิสิตได้ทุกคน (อาจารย์ประจำวิชา / เจ้าหน้าที่ / Admin)
    const canViewAllStudents =
      isCourseAdmin || isStaff || role === "STAFF" || role === "ADMIN" || (role as string) === "COURSE_INSTRUCTOR";

    // 3. คอมเมนต์ CV ของนิสิตในความดูแล (route ตรวจซ้ำว่าเป็นอาจารย์ที่ปรึกษาของนิสิตคนนี้)
    // จับคู่จาก req.path (ไม่รวม query string) แบบตายตัวทั้งเส้น — กันการแนบ "/students/<id>" ไว้ใน query เพื่อผ่านสิทธิ์
    if ((isAdvisor || isSupervisor) && !canViewAllStudents) {
      const ADVISOR_ROUTES: Record<string, RegExp[]> = {
        GET: [/^\/students\/(\d+)\/?$/, /^\/super-admin\/students\/(\d+)\/cohort-info\/?$/],
        PUT: [/^\/students\/(\d+)\/placement-status\/?$/],
        POST: [/^\/students\/(\d+)\/cv-comments\/?$/],
        DELETE: [/^\/students\/(\d+)\/cv-comments\/\d+\/?$/],
      };
      const path = req.path || "";
      const idMatch = (ADVISOR_ROUTES[req.method] || []).map((re) => re.exec(path)).find(Boolean);
      if (idMatch) {
        // อาจารย์ที่ปรึกษา / อาจารย์นิเทศก์: เฉพาะนิสิตในความดูแลของตน
        const studentId = parseInt(idMatch[1], 10);
        const owned = staff
          ? await prisma.student.findFirst({
              where: {
                id: studentId,
                OR: [
                  ...(isAdvisor ? [advisedBy(staff.id)] : []),
                  ...(isSupervisor ? [{ supervisorId: staff.id }] : []),
                ],
              },
              select: { id: true },
            })
          : null;
        if (!owned) {
          return res.status(403).json({
            success: false,
            message: "เข้าถึงได้เฉพาะนิสิตในความดูแลของคุณ",
          });
        }
        return next();
      }
    }

    if (!isCourseAdmin && !isStaff && role !== "STAFF" && role !== "ADMIN" && (role as string) !== "COURSE_INSTRUCTOR") {
      return res.status(403).json({
        success: false,
        message: "ไม่มีสิทธิ์เข้าถึง (ต้องเป็นอาจารย์รายวิชา, เจ้าหน้าที่ หรือ Admin เท่านั้น)",
      });
    }

    next();
  } catch (err) {
    console.error("requireAdmin error:", err);
    res.status(500).json({ success: false, message: "เกิดข้อผิดพลาดในการตรวจสอบสิทธิ์" });
  }
}

export default requireAdmin;
