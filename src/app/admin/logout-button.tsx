"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { postJson } from "@/lib/api-client";

/** 退出登录。与「我的」页里的用法一致：调 /api/auth/logout 后回登录页。 */
export function LogoutButton() {
  const router = useRouter();
  async function logout() {
    try {
      await postJson<{ loggedOut: boolean }>("/api/auth/logout");
    } finally {
      router.replace("/login");
      router.refresh();
    }
  }
  return (
    <Button variant="outline" size="md" onClick={() => void logout()}>
      退出登录
    </Button>
  );
}
