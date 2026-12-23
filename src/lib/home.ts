/**
 * 「这个身份登录后该去哪」——全站唯一一份。
 *
 * 之前这句话散在三处（登录页、page-auth 的两个 redirect），
 * 加 ADMIN 时漏掉任何一处，管理员就会被扔进被试首页。
 * 这里是纯函数，服务端和客户端都能 import（不要在这个文件里碰 next/*）。
 */
export function homeFor(role: string): string {
  if (role === "ADMIN") return "/admin";
  if (role === "RESEARCHER") return "/r/experiments";
  return "/";
}
