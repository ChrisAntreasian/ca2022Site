import { isSafeRedirectTarget } from "./redirectTarget";

export const savedDestination = (redirectTo: string, fallback: string) => {
  const target = isSafeRedirectTarget(redirectTo) ? redirectTo : fallback;

  return `${target}${target.includes("?") ? "&" : "?"}saved=1`;
};
