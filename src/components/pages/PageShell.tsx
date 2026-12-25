"use client";

import React, { useEffect, useState, useRef } from "react";
import { createPortal } from "react-dom";
import { Timeline } from "../../app/timeline/Timeline";

function DashboardTimeline({ compact }: { compact: boolean }) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const main = document.querySelector("main.main-content");
    if (!main) return;
    const slot = document.createElement("div");
    main.prepend(slot);
    setHost(slot);
    return () => slot.remove();
  }, []);
  return host ? createPortal(<Timeline compact={compact} />, host) : null;
}

export interface PageShellProps {
  pageKey: string;
  title: string;
  styles: string[];
  scripts: string[];
  /** HTML ของหน้า · แบบฟังก์ชัน = สร้างตามผู้ใช้ (/auth/me) และ query string ตอนแสดงหน้า (คำนวณครั้งเดียว) */
  bodyHtml: string | ((ctx: { user: any | null; search: string }) => string);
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

// ข้อมูลผู้ใช้ล่าสุด (/auth/me) ในแท็บนี้ — ใช้แสดงหน้าได้ทันทีตอนเปลี่ยนหน้า (ไม่ต้องรอ /auth/me จนจอขาว)
// สิทธิ์จริงยังตรวจที่ /auth/me ทุกครั้ง และ API ฝั่ง server ตรวจ session เองเสมอ
export const AUTH_CACHE_KEY = "ict:auth-me";

function readAuthCache(): any | null {
  try {
    const raw = window.sessionStorage.getItem(AUTH_CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

function writeAuthCache(user: any | null) {
  try {
    if (user) window.sessionStorage.setItem(AUTH_CACHE_KEY, JSON.stringify(user));
    else window.sessionStorage.removeItem(AUTH_CACHE_KEY);
  } catch (_) {}
}

// ยังไม่ login → จำหน้าที่กำลังจะเปิด (เช่น ลิงก์จากอีเมลแจ้งเตือน) ไว้ในคุกกี้ 10 นาที แล้วไปหน้า login
// /auth/redirect จะพากลับมาหน้านี้หลัง login สำเร็จ
function goToLogin() {
  writeAuthCache(null);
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
  const userRef = useRef<any | null>(null);
  const bodyRef = useRef<string | null>(null);

  useEffect(() => {
    const isLoginPage = pageKey.toLowerCase() === "login";

    // เคย login ในแท็บนี้แล้ว → แสดงหน้าทันที แล้วค่อยยืนยันกับ /auth/me เบื้องหลัง
    const cachedUser = isLoginPage ? null : readAuthCache();
    if (cachedUser) {
      userRef.current = cachedUser;
      setAuthorized(true);
    }

    // กดออกจากระบบ → ล้างข้อมูลผู้ใช้ที่จำไว้ (คนถัดไปที่ login ในแท็บนี้จะไม่เห็นเมนู/ชื่อของคนก่อน)
    const onLogoutClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a[href^="/auth/logout"]');
      if (a) writeAuthCache(null);
    };
    document.addEventListener("click", onLogoutClick, true);

    fetch("/auth/me")
      .then((res) => res.json())
      .then((data) => {
        const isAuth = Boolean(data && data.authenticated && data.user);
        writeAuthCache(isAuth ? data.user : null);
        // หน้าแสดงจากข้อมูลของผู้ใช้คนอื่น (เช่นสลับบัญชีในแท็บเดิม) → โหลดหน้าใหม่ด้วยข้อมูลล่าสุด
        if (isAuth && cachedUser && cachedUser.id !== data.user.id) {
          window.location.reload();
          return;
        }
        if (isAuth && !userRef.current) userRef.current = data.user;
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
        } else if (cachedUser) {
          // เน็ต/ฐานข้อมูลสะดุดชั่วคราว แต่เคย login ในแท็บนี้แล้ว → คงหน้าไว้ (API ฝั่ง server ยังตรวจ session เอง)
          return;
        } else {
          goToLogin();
        }
      });
    return () => document.removeEventListener("click", onLogoutClick, true);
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
  // สร้าง HTML ครั้งเดียว — render ซ้ำต้องไม่แทน DOM ที่สคริปต์ผูก event ไว้แล้ว
  if (bodyRef.current === null) {
    bodyRef.current =
      typeof bodyHtml === "function"
        ? bodyHtml({ user: userRef.current, search: window.location.search })
        : bodyHtml;
  }

  return (
    <>
      {styles.map((css, idx) => (
        <style key={idx} dangerouslySetInnerHTML={{ __html: css }} />
      ))}
      <div className={STUDENT_PAGE_KEYS.has(pageKey) ? "student-scale" : undefined}>
        <div dangerouslySetInnerHTML={{ __html: bodyRef.current }} />
        {pageKey === "dashboard" && <DashboardTimeline compact={false} />}
        {children}
      </div>
    </>
  );
}
