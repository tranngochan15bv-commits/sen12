import type {
  AuthUser,
  ErrorRecord,
  MethodLibraryItem,
  UserSettings,
} from '../types/sen';

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

let unauthorizedHandler: ((message: string) => void) | null = null;

export function setUnauthorizedHandler(fn: ((message: string) => void) | null): void {
  unauthorizedHandler = fn;
}

export async function apiRequest<T>(
  url: string,
  options: RequestInit & { skipUnauthorizedCallback?: boolean } = {}
): Promise<T> {
  const { skipUnauthorizedCallback, headers, ...rest } = options;
  const mergedHeaders = new Headers(headers);
  mergedHeaders.set('X-Requested-With', 'SEN-Client');
  if (rest.body && !mergedHeaders.has('Content-Type')) {
    mergedHeaders.set('Content-Type', 'application/json');
  }

  let res: Response;
  try {
    res = await fetch(url, {
      ...rest,
      credentials: 'include',
      headers: mergedHeaders,
    });
  } catch {
    throw new ApiError(
      'Không thể kết nối tới máy chủ. Vui lòng kiểm tra đường truyền mạng và thử lại.',
      0,
      'NETWORK_ERROR'
    );
  }

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const message =
      typeof data.error === 'string'
        ? data.error
        : `Yêu cầu thất bại (mã ${res.status}).`;
    const code = typeof data.code === 'string' ? data.code : undefined;

    if (res.status === 401 && !skipUnauthorizedCallback && unauthorizedHandler) {
      unauthorizedHandler(message);
    }

    throw new ApiError(message, res.status, code);
  }

  return data as T;
}

export interface AuthSessionResponse {
  user: AuthUser;
  settings: UserSettings;
}

export interface NotebookPayload {
  records: ErrorRecord[];
  methods: MethodLibraryItem[];
  settings: UserSettings;
}

export function registerAccount(payload: {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
  rememberMe?: boolean;
}): Promise<AuthSessionResponse> {
  return apiRequest<AuthSessionResponse>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
    skipUnauthorizedCallback: true,
  });
}

export function loginAccount(payload: {
  email: string;
  password: string;
  rememberMe: boolean;
}): Promise<AuthSessionResponse> {
  return apiRequest<AuthSessionResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
    skipUnauthorizedCallback: true,
  });
}

export function logoutAccount(): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>('/api/auth/logout', {
    method: 'POST',
    skipUnauthorizedCallback: true,
  });
}

export function fetchCurrentUser(): Promise<AuthSessionResponse> {
  return apiRequest<AuthSessionResponse>('/api/auth/me', {
    skipUnauthorizedCallback: true,
  });
}

export function updateUserProfile(payload: {
  fullName: string;
  settings: UserSettings;
}): Promise<AuthSessionResponse> {
  return apiRequest<AuthSessionResponse>('/api/auth/profile', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function fetchNotebook(): Promise<NotebookPayload> {
  return apiRequest<NotebookPayload>('/api/notebook');
}

export function createRecordApi(record: ErrorRecord): Promise<{ record: ErrorRecord }> {
  return apiRequest<{ record: ErrorRecord }>('/api/notebook/records', {
    method: 'POST',
    body: JSON.stringify(record),
  });
}

export function updateRecordApi(record: ErrorRecord): Promise<{ record: ErrorRecord }> {
  return apiRequest<{ record: ErrorRecord }>(
    `/api/notebook/records/${encodeURIComponent(record.id)}`,
    {
      method: 'PUT',
      body: JSON.stringify(record),
    }
  );
}

export function deleteRecordApi(id: string): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>(
    `/api/notebook/records/${encodeURIComponent(id)}`,
    {
      method: 'DELETE',
    }
  );
}

export function saveMethodApi(method: MethodLibraryItem): Promise<{ method: MethodLibraryItem }> {
  return apiRequest<{ method: MethodLibraryItem }>('/api/notebook/methods', {
    method: 'POST',
    body: JSON.stringify(method),
  });
}

export function updateSettingsApi(settings: UserSettings): Promise<AuthSessionResponse> {
  return apiRequest<AuthSessionResponse>('/api/notebook/settings', {
    method: 'PUT',
    body: JSON.stringify(settings),
  });
}

export function importNotebookApi(payload: NotebookPayload): Promise<NotebookPayload> {
  return apiRequest<NotebookPayload>('/api/notebook/import', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function seedDemoNotebookApi(): Promise<NotebookPayload> {
  return apiRequest<NotebookPayload>('/api/notebook/seed-demo', {
    method: 'POST',
  });
}

export function clearAllNotebookApi(): Promise<NotebookPayload> {
  return apiRequest<NotebookPayload>('/api/notebook/all', {
    method: 'DELETE',
  });
}
