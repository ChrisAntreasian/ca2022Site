const isSafeTarget = (redirectTo: string): boolean => {
  if (!redirectTo.startsWith("/")) {
    return false;
  }
  if (redirectTo.includes("//") || redirectTo.includes("/\\")) {
    return false;
  }
  return !/[^!-~]/.test(redirectTo);
};

export const savedDestination = (redirectTo: string, fallback: string) => {
  const target = isSafeTarget(redirectTo) ? redirectTo : fallback;

  return `${target}${target.includes("?") ? "&" : "?"}saved=1`;
};
