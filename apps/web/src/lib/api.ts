export const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';

export interface HealthResponse {
  status: string;
  db?: string;
  database?: string;
  timestamp?: string;
  service?: string;
  version?: string;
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
