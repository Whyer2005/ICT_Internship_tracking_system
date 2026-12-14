"use client";

import React, { useEffect, useState, useRef } from "react";

export interface PageShellProps {
  pageKey: string;
  title: string;
  styles: string[];
  scripts: string[];
  bodyHtml: string;
  children?: React.ReactNode;
}

// pageKey ของหน้าฝั่งนิสิต: หน้าเหล่านี้จะถูกครอบด้วย .student-scale เพื่อขยายสเกลการแสดงผล
// (ดู src/css/main.css ส่วน "Student pages scale") หน้าอาจารย์ / admin / login ไม่อยู่ในรายการนี้
const STUDENT_PAGE_KEYS = new Set<string>([
  "dashboard",
  "status_all",
  "Profile",
  "Personal_Information",
  "checklist",
  "CV",
  "Certificate",
  "submission_status",
  "report_issue",
]);

// ยังไม่ login → จำหน้าที่กำลังจะเปิด (เช่น ลิงก์จากอีเมลแจ้งเตือน) ไว้ในคุกกี้ 10 นาที แล้วไปหน้า login
// /auth/redirect จะพากลับมาหน้านี้หลัง login สำเร็จ
function goToLogin() {
  const target = window.location.pathname + window.location.search;
  if (target !== "/" && !target.startsWith("/login")) {
    document.cookie = `post_login_redirect=${encodeURIComponent(target)}; path=/; max-age=600; SameSite=Lax`;
  }
  window.location.replace("/login");
}

function resolveScriptUrl(src: string): string {
  const clean = src.replace(/^\.\.\//, "/").replace(/^\.\//, "/");
  if (clean.startsWith("/components/") || clean.startsWith("/api/")) {
    return `/client-scripts${clean}`;
  }
  return clean;
}

function loadScriptSequential(src: string): Promise<void> {
  return new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = `${resolveScriptUrl(src)}?v=${Date.now()}`;
    script.async = false;
    script.onload = () => resolve();
    script.onerror = () => {
      console.error(`Failed to load script: ${src}`);
      resolve();
    };
    document.body.appendChild(script);
  });
}

export default function PageShell({
  pageKey,
  title,
  styles,
  scripts,
  bodyHtml,
  children,
}: PageShellProps) {
  const [authorized, setAuthorized] = useState<boolean>(false);
  const scriptsExecutedRef = useRef<boolean>(false);

  useEffect(() => {
    const isLoginPage = pageKey.toLowerCase() === "login";

    fetch("/auth/me")
      .then((res) => res.json())
      .then((data) => {
        const isAuth = Boolean(data && data.authenticated && data.user);
        if (isLoginPage) {
          if (isAuth) {
            const role = data.user.role;
            const isCourseAdminOrStaff = Boolean(
              data.user.isCourseAdmin ||
                data.user.isStaff ||
                role === "STAFF" ||
                role === "ADMIN"
            );
            const isAdvOrSup = Boolean(
              data.user.isAdvisor ||
                data.user.isSupervisor ||
                role === "ADVISOR"
            );
            if (data.user.activeRoleMode === "COURSE_INSTRUCTOR") {
              window.location.replace("/course-dashboard");
            } else if (isCourseAdminOrStaff) {
              window.location.replace("/admin-dashboard");
            } else if (isAdvOrSup) {
              window.location.replace("/advisor-dashboard");
            } else {
              window.location.replace("/student-dashboard");
            }
            return;
          }
          setAuthorized(true);
        } else {
          if (!isAuth) {
            goToLogin();
            return;
          }
          setAuthorized(true);
        }
      })
      .catch(() => {
        if (isLoginPage) {
          setAuthorized(true);
        } else {
          goToLogin();
        }
      });
  }, [pageKey]);

  useEffect(() => {
    if (!authorized || scriptsExecutedRef.current) return;
    scriptsExecutedRef.current = true;

    if (title) {
      document.title = title;
    }

    (async () => {
      const w = window as any;
      w.__scriptsLoading = true;
      w.__domReadyQueue = [];

      for (const src of scripts) {
        await loadScriptSequential(src);
      }

      w.__scriptsLoading = false;
      const queue: any[] = w.__domReadyQueue || [];
      w.__domReadyQueue = [];

      for (const listener of queue) {
        try {
          if (typeof listener === "function") {
            listener(new Event("DOMContentLoaded"));
          } else if (listener && typeof listener.handleEvent === "function") {
            listener.handleEvent(new Event("DOMContentLoaded"));
          }
        } catch (err) {
          console.error("Error in DOMContentLoaded handler:", err);
        }
      }
    })();
  }, [authorized, title, scripts]);

  if (!authorized) {
    return null;
  }

  return (
    <>
      {styles.map((css, idx) => (
        <style key={idx} dangerouslySetInnerHTML={{ __html: css }} />
      ))}
      <div className={STUDENT_PAGE_KEYS.has(pageKey) ? "student-scale" : undefined}>
        <div dangerouslySetInnerHTML={{ __html: bodyHtml }} />
        {children}
      </div>
    </>
  );
}
