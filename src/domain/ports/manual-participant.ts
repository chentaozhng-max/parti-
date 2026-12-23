/**
 * 外部被试档案端口 —— 领域层只声明能力。
 *
 * 「外部被试」= 主试在微信群里收集来、没有平台账号的人。为了复用整条
 * 预约/日程/导出链路，落库时他们是一条 `User(source=MANUAL)`：
 * 没有 phone/email/passwordHash，永远登录不了。
 *
 * 两个方法对应两种情形：
 *   · findByPhone：主试录了手机号 → 先找已存在的账号（平台用户也认，
 *     同一个人以后自己注册了，预约记录不会分叉成两个人）
 *   · create：没有手机号 / 号码没对上 → 建一条轻量档案
 */
export type ManualParticipantProfile = {
  id: string;
  name: string;
  phone: string | null;
  source: string;
};

export interface ManualParticipantRepository {
  /** 按手机号找已有账号（不限来源）；没找到返回 null */
  findByPhone(phone: string): Promise<ManualParticipantProfile | null>;

  /** 建一条外部被试档案（source 由实现方固定写 MANUAL） */
  create(input: { name: string; phone: string | null; note: string | null }): Promise<ManualParticipantProfile>;
}
