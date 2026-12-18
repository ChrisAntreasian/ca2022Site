import type {
  CloudMagicianKind,
  CloudMagicianSide,
} from "#lib/editing/resources/cloud-magician/cloud-magician";

export type ComicPublicImage = {
  key: string;
  url: string;
  alt: string;
};

export type ComicPublicPost = {
  id: number;
  pageNumber: number;
  title: string;
  kind: CloudMagicianKind;
  side: CloudMagicianSide;
  copy: string;
  images: ComicPublicImage[];
};
