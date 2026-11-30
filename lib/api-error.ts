/** 与后端 ApiError 同形，单独成文件避免 api.ts ↔ engine 循环引用 */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}
