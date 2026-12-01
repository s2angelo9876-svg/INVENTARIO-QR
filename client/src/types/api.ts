export interface PublicMeta {
  title: string;
  entity: string;
  institution: string;
}

export interface ItemField {
  label: string;
  value: string;
}

export interface ItemImage {
  id: string;
  url: string;
  thumbUrl: string;
  order: number;
}

export interface ItemSummary {
  id: string;
  orden: number;
  codigoPatrimonial: string | null;
  denominacion: string;
  marca: string;
  modelo: string;
  serie: string;
  situacion: string;
  estado: string;
  imageCount: number;
  thumbUrl: string | null;
}

export interface ItemDetail {
  id: string;
  orden: number;
  codigoPatrimonial: string | null;
  denominacion: string;
  fields: ItemField[];
  general: ItemField[];
  images: ItemImage[];
}

export type PhotoFilter = 'all' | 'none' | 'partial' | 'complete';

export interface ItemsListResponse {
  items: ItemSummary[];
  total: number;
  counts: {
    none: number;
    partial: number;
    complete: number;
  };
}

export interface ImportSheetInfo {
  name: string;
  hidden: boolean;
}

export interface ImportColumnInfo {
  key: string;
  label: string;
}

export interface ImportPreviewResponse {
  importId: string;
  sheets: ImportSheetInfo[];
  sheet: string;
  headerRow: number;
  columns: ImportColumnInfo[];
  itemCount: number;
  general: ItemField[];
  sample: ItemSummary[];
  warnings: string[];
}

export interface ImportCommitResponse {
  created: number;
  updated: number;
  unchanged: number;
  totalItems: number;
  warnings: string[];
}

export interface NetworkAddress {
  iface: string;
  address: string;
}

export interface NetworkInfoResponse {
  addresses: NetworkAddress[];
  port: number;
  suggestedUrl: string;
}
