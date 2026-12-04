import type {
  ImportCommitResponse,
  ItemDetail,
  ItemImageInfo,
  ItemSummary,
  LabeledValue,
  ParsedImport,
  PublicMeta,
} from '../types.js';

export type SessionType = 'admin' | 'public';
export type PhotoFilter = 'all' | 'none' | 'partial' | 'complete';

export type MaybePromise<T> = T | Promise<T>;

export interface DataStore {
  readonly engine: 'sqlite' | 'postgres';
  readonly storageDir: string;
  init?(): Promise<void>;
  getSetting(key: string): MaybePromise<string | null>;
  setSetting(key: string, value: string): MaybePromise<void>;
  needsSetup(): MaybePromise<boolean>;
  saveInitialCredentials(adminPasswordHash: string, pinHash: string): MaybePromise<boolean>;
  createSession(type: SessionType, ttlMs: number, now?: number): MaybePromise<string>;
  hasValidSession(
    rawToken: string | undefined,
    expectedTypes: SessionType[],
    now?: number
  ): MaybePromise<boolean>;
  deleteSession(rawToken: string | undefined): MaybePromise<void>;
  pruneExpiredSessions(now?: number): MaybePromise<void>;
  getPublicMeta(): MaybePromise<PublicMeta | null>;
  getGeneralMeta(): MaybePromise<LabeledValue[]>;
  getExportColumns(): MaybePromise<string[]>;
  listItemsForExport(): MaybePromise<Array<{ fields: LabeledValue[]; imageCount: number }>>;
  commitImport(parsed: ParsedImport, now?: number): MaybePromise<ImportCommitResponse>;
  listItems(params: {
    q: string;
    photos: PhotoFilter;
    page: number;
    pageSize: number;
  }): MaybePromise<{
    items: ItemSummary[];
    total: number;
    counts: { none: number; partial: number; complete: number };
  }>;
  getItemImages(itemId: string): MaybePromise<ItemImageInfo[]>;
  getItemDetail(id: string): MaybePromise<ItemDetail | null>;
  findPublicItem(query: string): MaybePromise<ItemDetail | null>;
  getImageOwner(imageId: string): MaybePromise<{ id: string; itemId: string } | null>;
  updateItemFields(
    id: string,
    patch: Record<string, string>,
    now?: number
  ): MaybePromise<ItemDetail | null>;
  getItemImageCount(itemId: string): MaybePromise<number | null>;
  addItemImages(
    itemId: string,
    imageIds: string[],
    maxImages?: number,
    now?: number
  ): MaybePromise<
    | { ok: true; images: ItemImageInfo[] }
    | { ok: false; reason: 'NOT_FOUND' | 'LIMIT'; current: number }
  >;
  deleteItemImage(itemId: string, imageId: string): MaybePromise<boolean>;
  reorderItemImages(
    itemId: string,
    imageIds: string[]
  ): MaybePromise<
    { ok: true; images: ItemImageInfo[] } | { ok: false; reason: 'NOT_FOUND' | 'INVALID' }
  >;
  close(): MaybePromise<void>;
}
