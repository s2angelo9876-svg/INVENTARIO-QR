import type {
  ImportCommitResponse,
  ImportPreviewResponse,
  ItemDetail,
  ItemImage,
  ItemsListResponse,
  NetworkInfoResponse,
  PhotoFilter,
  PublicMeta,
} from '../types/api';

export class ApiError extends Error {
  status: number;
  code: string;
  retryAfterSeconds?: number;
  max?: number;
  current?: number;

  constructor(
    status: number,
    code: string,
    message: string,
    extra?: { retryAfterSeconds?: number; max?: number; current?: number }
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = extra?.retryAfterSeconds;
    this.max = extra?.max;
    this.current = extra?.current;
  }
}

async function request<T>(input: string, init?: RequestInit): Promise<T> {
  const res = await fetch(input, {
    credentials: 'same-origin',
    ...init,
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const contentType = res.headers.get('content-type') ?? '';
  const isJson = contentType.includes('application/json');
  const body = isJson ? await res.json().catch(() => null) : null;

  if (!res.ok) {
    const code = (body && typeof body.error === 'string' && body.error) || `HTTP_${res.status}`;
    const msg =
      (body && typeof body.message === 'string' && body.message) ||
      `Error ${res.status} en la solicitud`;
    throw new ApiError(res.status, code, msg, {
      retryAfterSeconds: typeof body?.retryAfterSeconds === 'number' ? body.retryAfterSeconds : undefined,
      max: typeof body?.max === 'number' ? body.max : undefined,
      current: typeof body?.current === 'number' ? body.current : undefined,
    });
  }

  return body as T;
}

export const api = {
  getSetupStatus(): Promise<{ needsSetup: boolean }> {
    return request('/api/setup/status');
  },

  submitSetup(payload: { adminPassword: string; pin: string }): Promise<void> {
    return request('/api/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  getPublicMeta(): Promise<PublicMeta | null> {
    return request('/api/public/meta');
  },

  publicLookup(payload: { item: string; pin?: string }): Promise<{ item: ItemDetail }> {
    return request('/api/public/lookup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  publicLogout(): Promise<void> {
    return request('/api/public/logout', { method: 'POST', keepalive: true });
  },

  adminLogin(password: string): Promise<void> {
    return request('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
  },

  adminLogout(): Promise<void> {
    return request('/api/admin/logout', { method: 'POST', keepalive: true });
  },

  adminMe(): Promise<{ ok: boolean }> {
    return request('/api/admin/me');
  },

  getAdminItems(params: {
    q?: string;
    photos?: PhotoFilter;
    page?: number;
    pageSize?: number;
  }): Promise<ItemsListResponse> {
    const search = new URLSearchParams();
    if (params.q) search.set('q', params.q);
    if (params.photos) search.set('photos', params.photos);
    if (params.page) search.set('page', String(params.page));
    if (params.pageSize) search.set('pageSize', String(params.pageSize));
    return request(`/api/admin/items?${search.toString()}`);
  },

  getAdminItem(id: string): Promise<ItemDetail> {
    return request(`/api/admin/items/${encodeURIComponent(id)}`);
  },

  updateAdminItem(id: string, fields: Record<string, string>): Promise<ItemDetail> {
    return request(`/api/admin/items/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields }),
    });
  },

  uploadItemImages(id: string, files: File[]): Promise<{ images: ItemImage[] }> {
    const formData = new FormData();
    for (const file of files) {
      formData.append('images', file);
    }
    return request(`/api/admin/items/${encodeURIComponent(id)}/images`, {
      method: 'POST',
      body: formData,
    });
  },

  deleteItemImage(itemId: string, imageId: string): Promise<void> {
    return request(
      `/api/admin/items/${encodeURIComponent(itemId)}/images/${encodeURIComponent(imageId)}`,
      { method: 'DELETE' }
    );
  },

  reorderItemImages(itemId: string, imageIds: string[]): Promise<{ images: ItemImage[] }> {
    return request(`/api/admin/items/${encodeURIComponent(itemId)}/images/order`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageIds }),
    });
  },

  previewImport(file: File, options?: { sheet?: string; keyColumn?: string }): Promise<ImportPreviewResponse> {
    const formData = new FormData();
    formData.append('file', file);
    if (options?.sheet) formData.append('sheet', options.sheet);
    if (options?.keyColumn) formData.append('keyColumn', options.keyColumn);
    return request('/api/admin/import/preview', {
      method: 'POST',
      body: formData,
    });
  },

  commitImport(importId: string): Promise<ImportCommitResponse> {
    return request('/api/admin/import/commit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ importId }),
    });
  },

  updatePin(pin: string): Promise<void> {
    return request('/api/admin/settings/pin', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin }),
    });
  },

  updatePassword(currentPassword: string, newPassword: string): Promise<void> {
    return request('/api/admin/settings/password', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword, newPassword }),
    });
  },

  getNetworkInfo(): Promise<NetworkInfoResponse> {
    return request('/api/admin/network');
  },

  getQrUrl(targetUrl: string, format: 'png' | 'svg'): string {
    const params = new URLSearchParams({ url: targetUrl, format });
    return `/api/admin/qr?${params.toString()}`;
  },
};
