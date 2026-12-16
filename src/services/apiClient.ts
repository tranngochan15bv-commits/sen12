import { auth } from './firebase';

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

  const currentUser = auth.currentUser;
  if (currentUser && !mergedHeaders.has('Authorization')) {
    try {
      const idToken = await currentUser.getIdToken();
      if (idToken) {
        mergedHeaders.set('Authorization', `Bearer ${idToken}`);
      }
    } catch {
      // Fall through; server will respond with 401 if token could not be minted
    }
  }

  let res: Response;
  try {
    res = await fetch(url, {
      ...rest,
      headers: mergedHeaders,
    });
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') {
      throw new ApiError('Yêu cầu đã được hủy.', 499, 'ABORT_ERR');
    }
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
