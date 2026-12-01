export interface PublicMeta {
  title: string;
  entity: string;
  institution: string;
}

export interface LabeledValue {
  label: string;
  value: string;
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

export interface ItemImageInfo {
  id: string;
  url: string;
  thumbUrl: string;
  order: number;
}

export interface ItemDetail {
  id: string;
  orden: number;
  codigoPatrimonial: string | null;
  denominacion: string;
  fields: LabeledValue[];
  general: LabeledValue[];
  images: ItemImageInfo[];
}

export interface SheetInfo {
  name: string;
  hidden: boolean;
}

export interface ColumnInfo {
  key: string;
  label: string;
}

export interface ParsedImportItem {
  orden: number;
  codigoPatrimonial: string | null;
  denominacion: string;
  marca: string;
  modelo: string;
  tipo: string;
  color: string;
  serie: string;
  ancho: string;
  largo: string;
  alto: string;
  otros: string;
  situacion: string;
  estado: string;
  observacion: string;
  fields: LabeledValue[];
  searchText: string;
}

export interface ParsedImport {
  sheets: SheetInfo[];
  sheet: string;
  headerRow: number;
  columns: ColumnInfo[];
  meta: PublicMeta;
  general: LabeledValue[];
  items: ParsedImportItem[];
  warnings: string[];
}

export interface ImportPreviewResponse {
  importId: string;
  sheets: SheetInfo[];
  sheet: string;
  headerRow: number;
  columns: ColumnInfo[];
  itemCount: number;
  general: LabeledValue[];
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
