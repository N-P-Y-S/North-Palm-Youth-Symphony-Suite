export const MY_STICKERS = "My Stickers";

export interface LibrarySticker {
  id: string;
  name: string;
  category: string;
  src: string;
}

/** Built-in sticker packs can be added here later. The Stickers tab reads this list. */
export const BUILTIN_STICKERS: LibrarySticker[] = [];

export const STICKER_CATEGORIES: { id: string; name: string }[] = [];
