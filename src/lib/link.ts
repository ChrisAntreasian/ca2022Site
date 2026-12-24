const isStippable = (char: string): boolean => {
  const code = char.codePointAt(0) ?? 0;
  return code <= 0x20 || code === 0x7f;
};

export const safeLinkHref = (
  href: string | null | undefined,
): string | undefined => {
  if (!href) return undefined;
  const trimmed = href.trim();
  if (!trimmed) return undefined;
  const schemeFree = [...trimmed].filter((c) => !isStippable(c)).join("");
  if (!/^[a-z][a-z0-9+.-]*:/i.test(schemeFree)) return trimmed;
  return /^(https?:|mailto:|tel:)/i.test(schemeFree) ? trimmed : undefined;
};
