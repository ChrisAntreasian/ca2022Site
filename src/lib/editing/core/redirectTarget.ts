export const isSafeRedirectTarget = (value: unknown): value is string => {
  if (typeof value !== "string" || !value.startsWith("/")) {
    return false;
  }
  if (value.includes("//") || value.includes("/\\")) {
    return false;
  }
  return !/[^!-~]/.test(value);
};
