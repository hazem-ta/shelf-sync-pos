import type {
  CompleteOnboardingInput,
  TenantContextResponse,
  UpdateTenantSettingsInput,
} from '@shelf-sync/shared';

export const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';

export interface HealthResponse {
  status: string;
  db?: string;
  database?: string;
  timestamp?: string;
  service?: string;
  version?: string;
}

async function parseErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const body = (await response.json()) as {
      message?: string | string[];
      error?: string;
    };
    if (Array.isArray(body.message) && body.message.length > 0) {
      return body.message.join('، ');
    }
    if (typeof body.message === 'string' && body.message.trim()) {
      return body.message;
    }
    if (typeof body.error === 'string' && body.error.trim()) {
      return body.error;
    }
  } catch {
    // Ignore non-JSON error payloads
  }
  return `${fallback} (${response.status})`;
}

export async function fetchHealth(): Promise<HealthResponse> {
  const response = await fetch(`${API_BASE_URL}/health`, {
    method: 'GET',
    credentials: 'include',
    headers: {
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`فشل الاتصال بالخادم (${response.status})`);
  }

  return response.json() as Promise<HealthResponse>;
}

export async function fetchTenantContext(token: string): Promise<TenantContextResponse> {
  const response = await fetch(`${API_BASE_URL}/tenants/me`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, 'تعذر تحميل بيانات المتجر'));
  }

  return response.json() as Promise<TenantContextResponse>;
}

export async function completeOnboarding(
  token: string,
  input: CompleteOnboardingInput,
): Promise<TenantContextResponse> {
  const response = await fetch(`${API_BASE_URL}/tenants/onboarding`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(input),
  });

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, 'تعذر حفظ إعدادات المتجر'));
  }

  return response.json() as Promise<TenantContextResponse>;
}

export async function updateTenantSettings(
  token: string,
  input: UpdateTenantSettingsInput,
): Promise<TenantContextResponse> {
  const response = await fetch(`${API_BASE_URL}/tenants/settings`, {
    method: 'PATCH',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(input),
  });

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, 'تعذر تحديث إعدادات المتجر'));
  }

  return response.json() as Promise<TenantContextResponse>;
}
