/**
 * 账号端口 —— 领域层对「账号存在哪」的唯一认知。
 *
 * 只描述「按邮箱取账号」「建一个带密码的账号」「改身份」这类**能力**，
 * 一个字都不提 Prisma。实现放在 adapters/db/prisma/account-repo.ts。
 *
 * 为什么不复用 `UserDelegate` 那种「把 findUnique 直接穿出去」的形状：
 * 那等于把 ORM 的查询语言搬到领域层。这里的每个方法都是**业务动作**，
 * 换存储时只要实现这几个动作，用例一行不用改。
 */

/** 账号记录（登录 / 注册需要的全部字段） */
export type AccountRecord = {
  id: string;
  email: string | null;
  phone: string | null;
  name: string;
  role: string;
  /** scrypt 哈希串；手机号验证码账号为 null */
  passwordHash: string | null;
  studentVerified: boolean;
  profileCompleted: boolean;
  creditScore: number;
};

export type CreateAccountInput = {
  email: string;
  passwordHash: string;
  name: string;
  role: string;
};

export interface AccountRepository {
  /** 邮箱查账号。邮箱大小写在 schema 层已归一，这里按原样查 */
  findByEmail(email: string): Promise<AccountRecord | null>;

  /** 按 id 查账号（管理员代登录时用） */
  findById(id: string): Promise<AccountRecord | null>;

  /** 按手机号查账号（演示账号是手机号登录的老账号，没有邮箱） */
  findByPhone(phone: string): Promise<AccountRecord | null>;

  /** 建一个邮箱 + 密码账号。邮箱重复时抛错（唯一约束由存储保证） */
  create(input: CreateAccountInput): Promise<AccountRecord>;

  /** 改身份，并返回改后的记录 */
  changeRole(id: string, role: string): Promise<AccountRecord>;

  /**
   * 是不是「空账号」：没发布过实验、也没有信誉流水。
   * 用于「登录时选的身份和账号身份不一致」的放行判断。
   */
  isFresh(id: string): Promise<boolean>;
}

/** 验证码记录 */
export type VerifyCodeRecord = {
  id: string;
  target: string;
  /** 用途。注册码不能拿去登录，读记录时带上它便于断言隔离 */
  purpose: string;
  code: string;
  /** 已尝试校验失败的次数；达到上限后该码作废 */
  attempts: number;
  expiresAt: Date;
  createdAt: Date;
};

export type IssueVerifyCodeInput = {
  target: string;
  purpose: VerifyCodePurpose;
  code: string;
  expiresAt: Date;
};

/**
 * 验证码用途。**必须隔离**：
 * 注册码不能拿去登录、登录码不能拿去注册 —— 否则「注册页收到的码」
 * 等于「任意已有账号的登录凭据」。
 */
export const VerifyCodePurpose = {
  REGISTER: "REGISTER",
  LOGIN: "LOGIN",
  EDU_EMAIL: "EDU_EMAIL",
} as const;
export type VerifyCodePurpose = (typeof VerifyCodePurpose)[keyof typeof VerifyCodePurpose];

export interface VerifyCodeRepository {
  /** 该 target 最近一条未消费的记录（冷却窗口与登录校验都用它） */
  latestUnconsumed(target: string, purpose: VerifyCodePurpose): Promise<VerifyCodeRecord | null>;

  /** 落一条新码，返回其 id（发信失败时要用它把这条作废） */
  issue(input: IssueVerifyCodeInput): Promise<string>;
  /** 标记已消费 */
  consume(id: string): Promise<void>;

  /** 删除（发信失败时把这条作废，避免留下一条用户永远收不到的「有效码」） */
  discard(id: string): Promise<void>;

  /**
   * 记一次校验失败，返回累计失败次数。
   * 达到 `MAX_CODE_ATTEMPTS` 时调用方应当 consume/discard 掉这条码。
   */
  bumpAttempts(id: string): Promise<number>;
}
