import type {
  CloudMagicianKind,
  CloudMagicianSide,
} from "#lib/editing/resources/cloud-magician/cloud-magician";

export type ComicPlacement =
  "single-left" | "single-right" | "spread" | "double";

export const comicPlacement = (
  kind: CloudMagicianKind,
  side: CloudMagicianSide,
): ComicPlacement => {
  if (kind === "spread") {
    return "spread";
  }

  if (kind === "double") {
    return "double";
  }

  return side === "left" ? "single-left" : "single-right";
};

export const comicPlacementClass = (
  kind: CloudMagicianKind,
  side: CloudMagicianSide,
): string => `comic-post--${comicPlacement(kind, side)}`;
