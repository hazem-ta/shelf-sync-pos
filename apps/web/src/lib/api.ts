import type {
  CancelRecordInput,
  CategoryResponse,
  CloseShiftInput,
  CompleteOnboardingInput,
  CreateCategoryInput,
  CreateExpenseInput,
  CreateOwnerTransactionInput,
  CreatePartyInput,
  CreatePartyPaymentInput,
  CreateProductInput,
  CreatePurchaseInput,
  CreatePurchaseReturnInput,
  CreateSafeTransferInput,
  CreateSaleInput,
  CreateSaleReturnInput,
  CreateUnitInput,
  DashboardSummaryResponse,
  EmailDispatchResponse,
  ExpenseResponse,
  OpenShiftInput,
  OwnerTransactionResponse,
  PartyResponse,
  PartyStatementResponse,
  PaymentStatusFilter,
  ProductResponse,
  PurchaseDetailResponse,
  PurchaseResponse,
  PurchaseReturnResponse,
  ReconciliationSummaryResponse,
  ReportsOverviewResponse,
  SafeBalances,
  SafesSummaryResponse,
  SafeTransferResponse,
  SafeType,
  SaleDetailResponse,
  SaleResponse,
  SaleReturnResponse,
  SendInvoiceEmailInput,
  SendLowStockAlertInput,
  ShiftResponse,
  SubmitOpeningStockInput,
  TenantContextResponse,
  UnitResponse,
  UpdateCategoryInput,
  UpdatePartyInput,
  UpdateProductInput,
  UpdateSafeOpeningBalancesInput,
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

export interface StorageUploadResponse {
  objectKey: string;
  url: string | null;
  contentType: string;
}

export interface OpeningStockResult {
  openingStockDone: true;
  updatedCount: number;
}

export interface PartyPaymentResponse {
  id: string;
  partyId: string;
  safeType: SafeType;
  amount: number;
  date: string;
  notes: string;
  createdByUserId: string;
  cancelledAt: string | null;
  cancelReason: string | null;
  createdAt: string;
}

export interface PartyPaymentMutationResponse {
  payment: PartyPaymentResponse;
  currentBalance: number;
}

export interface OpeningBalancesUpdateResponse {
  balances: SafeBalances;
  cardSafeEnabled: boolean;
  openingBalances: {
    cash: number;
    wallet: number;
    card: number;
  };
}

export function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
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

async function apiRequest<T>(
  path: string,
  options: {
    method: 'GET' | 'POST' | 'PATCH' | 'PUT';
    token: string;
    body?: unknown;
    idempotencyKey?: string;
    fallbackError: string;
  },
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    Authorization: `Bearer ${options.token}`,
  };

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.idempotencyKey) {
    headers['Idempotency-Key'] = options.idempotencyKey;
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method,
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, options.fallbackError));
  }

  return response.json() as Promise<T>;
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
  return apiRequest<TenantContextResponse>('/tenants/me', {
    method: 'GET',
    token,
    fallbackError: 'تعذر تحميل بيانات المتجر',
  });
}

export async function completeOnboarding(
  token: string,
  input: CompleteOnboardingInput,
): Promise<TenantContextResponse> {
  return apiRequest<TenantContextResponse>('/tenants/onboarding', {
    method: 'POST',
    token,
    body: input,
    fallbackError: 'تعذر حفظ إعدادات المتجر',
  });
}

export async function updateTenantSettings(
  token: string,
  input: UpdateTenantSettingsInput,
): Promise<TenantContextResponse> {
  return apiRequest<TenantContextResponse>('/tenants/settings', {
    method: 'PATCH',
    token,
    body: input,
    fallbackError: 'تعذر تحديث إعدادات المتجر',
  });
}

export async function uploadAsset(
  token: string,
  purpose: 'logos' | 'products',
  file: File,
): Promise<StorageUploadResponse> {
  const formData = new FormData();
  formData.append('file', file);

  const response = await fetch(`${API_BASE_URL}/storage/upload?purpose=${purpose}`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: formData,
  });

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, 'تعذر رفع الصورة'));
  }

  return response.json() as Promise<StorageUploadResponse>;
}

// --- Catalog ---

export async function fetchCategories(token: string): Promise<CategoryResponse[]> {
  return apiRequest<CategoryResponse[]>('/catalog/categories', {
    method: 'GET',
    token,
    fallbackError: 'تعذر تحميل الفئات',
  });
}

export async function createCategory(
  token: string,
  input: CreateCategoryInput,
): Promise<CategoryResponse> {
  return apiRequest<CategoryResponse>('/catalog/categories', {
    method: 'POST',
    token,
    body: input,
    fallbackError: 'تعذر إضافة الفئة',
  });
}

export async function updateCategory(
  token: string,
  id: string,
  input: UpdateCategoryInput,
): Promise<CategoryResponse> {
  return apiRequest<CategoryResponse>(`/catalog/categories/${id}`, {
    method: 'PATCH',
    token,
    body: input,
    fallbackError: 'تعذر تحديث الفئة',
  });
}

export async function fetchUnits(token: string): Promise<UnitResponse[]> {
  return apiRequest<UnitResponse[]>('/catalog/units', {
    method: 'GET',
    token,
    fallbackError: 'تعذر تحميل الوحدات',
  });
}

export async function createUnit(
  token: string,
  input: CreateUnitInput,
): Promise<UnitResponse> {
  return apiRequest<UnitResponse>('/catalog/units', {
    method: 'POST',
    token,
    body: input,
    fallbackError: 'تعذر إضافة الوحدة',
  });
}

export interface FetchProductsParams {
  search?: string;
  categoryId?: string;
  lowStockOnly?: boolean;
  includeInactive?: boolean;
}

export async function fetchProducts(
  token: string,
  params?: FetchProductsParams,
): Promise<ProductResponse[]> {
  const qs = new URLSearchParams();
  if (params?.search?.trim()) qs.set('search', params.search.trim());
  if (params?.categoryId) qs.set('categoryId', params.categoryId);
  if (params?.lowStockOnly) qs.set('lowStockOnly', 'true');
  if (params?.includeInactive) qs.set('includeInactive', 'true');
  const query = qs.toString();

  return apiRequest<ProductResponse[]>(`/catalog/products${query ? `?${query}` : ''}`, {
    method: 'GET',
    token,
    fallbackError: 'تعذر تحميل الأصناف',
  });
}

export async function createProduct(
  token: string,
  input: CreateProductInput,
): Promise<ProductResponse> {
  return apiRequest<ProductResponse>('/catalog/products', {
    method: 'POST',
    token,
    body: input,
    fallbackError: 'تعذر إضافة الصنف',
  });
}

export async function updateProduct(
  token: string,
  id: string,
  input: UpdateProductInput,
): Promise<ProductResponse> {
  return apiRequest<ProductResponse>(`/catalog/products/${id}`, {
    method: 'PATCH',
    token,
    body: input,
    fallbackError: 'تعذر تحديث الصنف',
  });
}

export async function submitOpeningStock(
  token: string,
  input: SubmitOpeningStockInput,
  idempotencyKey: string,
): Promise<OpeningStockResult> {
  return apiRequest<OpeningStockResult>('/catalog/opening-stock', {
    method: 'POST',
    token,
    body: input,
    idempotencyKey,
    fallbackError: 'تعذر اعتماد الأرصدة الافتتاحية للمخزون',
  });
}

// --- Parties (Customers & Suppliers) ---

export interface FetchPartiesParams {
  search?: string;
  hasBalanceOnly?: boolean;
  includeInactive?: boolean;
}

function buildPartiesQuery(params?: FetchPartiesParams): string {
  const qs = new URLSearchParams();
  if (params?.search?.trim()) qs.set('search', params.search.trim());
  if (params?.hasBalanceOnly) qs.set('hasBalanceOnly', 'true');
  if (params?.includeInactive) qs.set('includeInactive', 'true');
  const str = qs.toString();
  return str ? `?${str}` : '';
}

export async function fetchCustomers(
  token: string,
  params?: FetchPartiesParams,
): Promise<PartyResponse[]> {
  return apiRequest<PartyResponse[]>(`/customers${buildPartiesQuery(params)}`, {
    method: 'GET',
    token,
    fallbackError: 'تعذر تحميل العملاء',
  });
}

export async function createCustomer(
  token: string,
  input: CreatePartyInput,
): Promise<PartyResponse> {
  return apiRequest<PartyResponse>('/customers', {
    method: 'POST',
    token,
    body: input,
    fallbackError: 'تعذر إضافة العميل',
  });
}

export async function updateCustomer(
  token: string,
  id: string,
  input: UpdatePartyInput,
): Promise<PartyResponse> {
  return apiRequest<PartyResponse>(`/customers/${id}`, {
    method: 'PATCH',
    token,
    body: input,
    fallbackError: 'تعذر تحديث بيانات العميل',
  });
}

export async function fetchCustomerStatement(
  token: string,
  id: string,
): Promise<PartyStatementResponse> {
  return apiRequest<PartyStatementResponse>(`/customers/${id}/statement`, {
    method: 'GET',
    token,
    fallbackError: 'تعذر تحميل كشف حساب العميل',
  });
}

export async function createCustomerPayment(
  token: string,
  id: string,
  input: CreatePartyPaymentInput,
  idempotencyKey: string,
): Promise<PartyPaymentMutationResponse> {
  return apiRequest<PartyPaymentMutationResponse>(`/customers/${id}/payments`, {
    method: 'POST',
    token,
    body: input,
    idempotencyKey,
    fallbackError: 'تعذر تسجيل تحصيل العميل',
  });
}

export async function cancelCustomerPayment(
  token: string,
  id: string,
  paymentId: string,
  input: CancelRecordInput,
): Promise<PartyPaymentMutationResponse> {
  return apiRequest<PartyPaymentMutationResponse>(
    `/customers/${id}/payments/${paymentId}/cancel`,
    {
      method: 'POST',
      token,
      body: input,
      fallbackError: 'تعذر إلغاء التحصيل',
    },
  );
}

export async function fetchSuppliers(
  token: string,
  params?: FetchPartiesParams,
): Promise<PartyResponse[]> {
  return apiRequest<PartyResponse[]>(`/suppliers${buildPartiesQuery(params)}`, {
    method: 'GET',
    token,
    fallbackError: 'تعذر تحميل الموردين',
  });
}

export async function createSupplier(
  token: string,
  input: CreatePartyInput,
): Promise<PartyResponse> {
  return apiRequest<PartyResponse>('/suppliers', {
    method: 'POST',
    token,
    body: input,
    fallbackError: 'تعذر إضافة المورد',
  });
}

export async function updateSupplier(
  token: string,
  id: string,
  input: UpdatePartyInput,
): Promise<PartyResponse> {
  return apiRequest<PartyResponse>(`/suppliers/${id}`, {
    method: 'PATCH',
    token,
    body: input,
    fallbackError: 'تعذر تحديث بيانات المورد',
  });
}

export async function fetchSupplierStatement(
  token: string,
  id: string,
): Promise<PartyStatementResponse> {
  return apiRequest<PartyStatementResponse>(`/suppliers/${id}/statement`, {
    method: 'GET',
    token,
    fallbackError: 'تعذر تحميل كشف حساب المورد',
  });
}

export async function createSupplierPayment(
  token: string,
  id: string,
  input: CreatePartyPaymentInput,
  idempotencyKey: string,
): Promise<PartyPaymentMutationResponse> {
  return apiRequest<PartyPaymentMutationResponse>(`/suppliers/${id}/payments`, {
    method: 'POST',
    token,
    body: input,
    idempotencyKey,
    fallbackError: 'تعذر تسجيل سداد المورد',
  });
}

export async function cancelSupplierPayment(
  token: string,
  id: string,
  paymentId: string,
  input: CancelRecordInput,
): Promise<PartyPaymentMutationResponse> {
  return apiRequest<PartyPaymentMutationResponse>(
    `/suppliers/${id}/payments/${paymentId}/cancel`,
    {
      method: 'POST',
      token,
      body: input,
      fallbackError: 'تعذر إلغاء الدفعة',
    },
  );
}

// --- Safes & Expenses ---

export async function fetchSafesSummary(token: string): Promise<SafesSummaryResponse> {
  return apiRequest<SafesSummaryResponse>('/safes/summary', {
    method: 'GET',
    token,
    fallbackError: 'تعذر تحميل بيانات الخزن',
  });
}

export async function updateSafeOpeningBalances(
  token: string,
  input: UpdateSafeOpeningBalancesInput,
): Promise<OpeningBalancesUpdateResponse> {
  return apiRequest<OpeningBalancesUpdateResponse>('/safes/opening-balances', {
    method: 'PUT',
    token,
    body: input,
    fallbackError: 'تعذر تحديث الأرصدة الافتتاحية للخزن',
  });
}

export async function createExpense(
  token: string,
  input: CreateExpenseInput,
  idempotencyKey: string,
): Promise<ExpenseResponse> {
  return apiRequest<ExpenseResponse>('/safes/expenses', {
    method: 'POST',
    token,
    body: input,
    idempotencyKey,
    fallbackError: 'تعذر تسجيل المصروف',
  });
}

export async function cancelExpense(
  token: string,
  id: string,
  input: CancelRecordInput,
): Promise<ExpenseResponse> {
  return apiRequest<ExpenseResponse>(`/safes/expenses/${id}/cancel`, {
    method: 'POST',
    token,
    body: input,
    fallbackError: 'تعذر إلغاء المصروف',
  });
}

export async function createSafeTransfer(
  token: string,
  input: CreateSafeTransferInput,
  idempotencyKey: string,
): Promise<SafeTransferResponse> {
  return apiRequest<SafeTransferResponse>('/safes/transfers', {
    method: 'POST',
    token,
    body: input,
    idempotencyKey,
    fallbackError: 'تعذر تنفيذ التحويل بين الخزن',
  });
}

export async function cancelSafeTransfer(
  token: string,
  id: string,
  input: CancelRecordInput,
): Promise<SafeTransferResponse> {
  return apiRequest<SafeTransferResponse>(`/safes/transfers/${id}/cancel`, {
    method: 'POST',
    token,
    body: input,
    fallbackError: 'تعذر إلغاء التحويل',
  });
}

export async function createOwnerTransaction(
  token: string,
  input: CreateOwnerTransactionInput,
  idempotencyKey: string,
): Promise<OwnerTransactionResponse> {
  return apiRequest<OwnerTransactionResponse>('/safes/owner-transactions', {
    method: 'POST',
    token,
    body: input,
    idempotencyKey,
    fallbackError: 'تعذر تسجيل حركة المالك',
  });
}

export async function cancelOwnerTransaction(
  token: string,
  id: string,
  input: CancelRecordInput,
): Promise<OwnerTransactionResponse> {
  return apiRequest<OwnerTransactionResponse>(
    `/safes/owner-transactions/${id}/cancel`,
    {
      method: 'POST',
      token,
      body: input,
      fallbackError: 'تعذر إلغاء حركة المالك',
    },
  );
}

// --- Sales & Sale Returns ---

export interface FetchInvoicesParams {
  search?: string;
  partyId?: string;
  fromDate?: string;
  toDate?: string;
  paymentStatus?: PaymentStatusFilter;
  includeCancelled?: boolean;
}

function buildInvoicesQuery(params: FetchInvoicesParams | undefined, partyParamName: string): string {
  const qs = new URLSearchParams();
  if (params?.search?.trim()) qs.set('search', params.search.trim());
  if (params?.partyId) qs.set(partyParamName, params.partyId);
  if (params?.fromDate) qs.set('fromDate', params.fromDate);
  if (params?.toDate) qs.set('toDate', params.toDate);
  if (params?.paymentStatus && params.paymentStatus !== 'all') {
    qs.set('paymentStatus', params.paymentStatus);
  }
  if (params?.includeCancelled) qs.set('includeCancelled', 'true');
  const str = qs.toString();
  return str ? `?${str}` : '';
}

export async function fetchSales(
  token: string,
  params?: FetchInvoicesParams,
): Promise<SaleResponse[]> {
  return apiRequest<SaleResponse[]>(`/sales${buildInvoicesQuery(params, 'customerId')}`, {
    method: 'GET',
    token,
    fallbackError: 'تعذر تحميل فواتير البيع',
  });
}

export async function fetchSaleDetail(
  token: string,
  id: string,
): Promise<SaleDetailResponse> {
  return apiRequest<SaleDetailResponse>(`/sales/${id}`, {
    method: 'GET',
    token,
    fallbackError: 'تعذر تحميل تفاصيل فاتورة البيع',
  });
}

export async function createSale(
  token: string,
  input: CreateSaleInput,
  idempotencyKey: string,
): Promise<SaleDetailResponse> {
  return apiRequest<SaleDetailResponse>('/sales', {
    method: 'POST',
    token,
    body: input,
    idempotencyKey,
    fallbackError: 'تعذر حفظ فاتورة البيع',
  });
}

export async function cancelSale(
  token: string,
  id: string,
  input: CancelRecordInput,
): Promise<SaleDetailResponse> {
  return apiRequest<SaleDetailResponse>(`/sales/${id}/cancel`, {
    method: 'POST',
    token,
    body: input,
    fallbackError: 'تعذر إلغاء فاتورة البيع',
  });
}

export async function sendSaleInvoiceEmail(
  token: string,
  id: string,
  input: SendInvoiceEmailInput,
): Promise<EmailDispatchResponse> {
  return apiRequest<EmailDispatchResponse>(`/sales/${id}/email`, {
    method: 'POST',
    token,
    body: input,
    fallbackError: 'تعذر إرسال الفاتورة بالبريد الإلكتروني',
  });
}

export async function fetchSaleReturns(
  token: string,
  params?: Pick<FetchInvoicesParams, 'partyId' | 'fromDate' | 'toDate' | 'includeCancelled'>,
): Promise<SaleReturnResponse[]> {
  return apiRequest<SaleReturnResponse[]>(
    `/returns/sales${buildInvoicesQuery(params, 'customerId')}`,
    {
      method: 'GET',
      token,
      fallbackError: 'تعذر تحميل مرتجعات البيع',
    },
  );
}

export async function createSaleReturn(
  token: string,
  input: CreateSaleReturnInput,
  idempotencyKey: string,
): Promise<SaleReturnResponse> {
  return apiRequest<SaleReturnResponse>('/returns/sales', {
    method: 'POST',
    token,
    body: input,
    idempotencyKey,
    fallbackError: 'تعذر تسجيل مرتجع البيع',
  });
}

export async function cancelSaleReturn(
  token: string,
  id: string,
  input: CancelRecordInput,
): Promise<SaleReturnResponse> {
  return apiRequest<SaleReturnResponse>(`/returns/sales/${id}/cancel`, {
    method: 'POST',
    token,
    body: input,
    fallbackError: 'تعذر إلغاء مرتجع البيع',
  });
}

// --- Purchases & Purchase Returns ---

export async function fetchPurchases(
  token: string,
  params?: FetchInvoicesParams,
): Promise<PurchaseResponse[]> {
  return apiRequest<PurchaseResponse[]>(
    `/purchases${buildInvoicesQuery(params, 'supplierId')}`,
    {
      method: 'GET',
      token,
      fallbackError: 'تعذر تحميل فواتير المشتريات',
    },
  );
}

export async function fetchPurchaseDetail(
  token: string,
  id: string,
): Promise<PurchaseDetailResponse> {
  return apiRequest<PurchaseDetailResponse>(`/purchases/${id}`, {
    method: 'GET',
    token,
    fallbackError: 'تعذر تحميل تفاصيل فاتورة المشتريات',
  });
}

export async function createPurchase(
  token: string,
  input: CreatePurchaseInput,
  idempotencyKey: string,
): Promise<PurchaseDetailResponse> {
  return apiRequest<PurchaseDetailResponse>('/purchases', {
    method: 'POST',
    token,
    body: input,
    idempotencyKey,
    fallbackError: 'تعذر حفظ فاتورة المشتريات',
  });
}

export async function cancelPurchase(
  token: string,
  id: string,
  input: CancelRecordInput,
): Promise<PurchaseDetailResponse> {
  return apiRequest<PurchaseDetailResponse>(`/purchases/${id}/cancel`, {
    method: 'POST',
    token,
    body: input,
    fallbackError: 'تعذر إلغاء فاتورة المشتريات',
  });
}

export async function fetchPurchaseReturns(
  token: string,
  params?: Pick<FetchInvoicesParams, 'partyId' | 'fromDate' | 'toDate' | 'includeCancelled'>,
): Promise<PurchaseReturnResponse[]> {
  return apiRequest<PurchaseReturnResponse[]>(
    `/returns/purchases${buildInvoicesQuery(params, 'supplierId')}`,
    {
      method: 'GET',
      token,
      fallbackError: 'تعذر تحميل مرتجعات التوريد',
    },
  );
}

export async function createPurchaseReturn(
  token: string,
  input: CreatePurchaseReturnInput,
  idempotencyKey: string,
): Promise<PurchaseReturnResponse> {
  return apiRequest<PurchaseReturnResponse>('/returns/purchases', {
    method: 'POST',
    token,
    body: input,
    idempotencyKey,
    fallbackError: 'تعذر تسجيل مرتجع التوريد',
  });
}

export async function cancelPurchaseReturn(
  token: string,
  id: string,
  input: CancelRecordInput,
): Promise<PurchaseReturnResponse> {
  return apiRequest<PurchaseReturnResponse>(`/returns/purchases/${id}/cancel`, {
    method: 'POST',
    token,
    body: input,
    fallbackError: 'تعذر إلغاء مرتجع التوريد',
  });
}

// --- Reconciliation & Notifications ---

export async function fetchReconciliationSummary(
  token: string,
  params?: { fromDate?: string; toDate?: string },
): Promise<ReconciliationSummaryResponse> {
  const qs = new URLSearchParams();
  if (params?.fromDate) qs.set('fromDate', params.fromDate);
  if (params?.toDate) qs.set('toDate', params.toDate);
  const str = qs.toString();
  return apiRequest<ReconciliationSummaryResponse>(
    `/reconciliation/summary${str ? `?${str}` : ''}`,
    {
      method: 'GET',
      token,
      fallbackError: 'تعذر تحميل ملخص المطابقة المحاسبية',
    },
  );
}

export async function sendLowStockAlert(
  token: string,
  input: SendLowStockAlertInput,
): Promise<EmailDispatchResponse> {
  return apiRequest<EmailDispatchResponse>('/notifications/low-stock-alert', {
    method: 'POST',
    token,
    body: input,
    fallbackError: 'تعذر إرسال تنبيه النواقص',
  });
}

// --- Barcode Lookup, Shifts & Reports ---

export async function lookupProductByCode(
  token: string,
  code: string,
): Promise<ProductResponse> {
  const qs = new URLSearchParams({ code: code.trim() });
  return apiRequest<ProductResponse>(`/catalog/products/lookup?${qs.toString()}`, {
    method: 'GET',
    token,
    fallbackError: 'لم يتم العثور على صنف بهذا الباركود',
  });
}

export async function fetchShifts(token: string): Promise<ShiftResponse[]> {
  return apiRequest<ShiftResponse[]>('/shifts', {
    method: 'GET',
    token,
    fallbackError: 'تعذر تحميل الورديات',
  });
}

export async function fetchActiveShift(
  token: string,
): Promise<ShiftResponse | null> {
  const response = await fetch(`${API_BASE_URL}/shifts/active`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, 'تعذر فحص الوردية الحالية'));
  }

  const text = await response.text();
  if (!text) return null;
  return JSON.parse(text) as ShiftResponse | null;
}

export async function openShift(
  token: string,
  input: OpenShiftInput,
): Promise<ShiftResponse> {
  return apiRequest<ShiftResponse>('/shifts/open', {
    method: 'POST',
    token,
    body: input,
    fallbackError: 'تعذر فتح الوردية',
  });
}

export async function closeShift(
  token: string,
  shiftId: string,
  input: CloseShiftInput,
): Promise<ShiftResponse> {
  return apiRequest<ShiftResponse>(`/shifts/${shiftId}/close`, {
    method: 'POST',
    token,
    body: input,
    fallbackError: 'تعذر إغلاق الوردية',
  });
}

export async function fetchDashboardSummary(
  token: string,
): Promise<DashboardSummaryResponse> {
  return apiRequest<DashboardSummaryResponse>('/reports/dashboard', {
    method: 'GET',
    token,
    fallbackError: 'تعذر تحميل مؤشرات لوحة التحكم',
  });
}

export async function fetchReportsOverview(
  token: string,
  params?: { fromDate?: string; toDate?: string },
): Promise<ReportsOverviewResponse> {
  const qs = new URLSearchParams();
  if (params?.fromDate) qs.set('fromDate', params.fromDate);
  if (params?.toDate) qs.set('toDate', params.toDate);
  const str = qs.toString();
  return apiRequest<ReportsOverviewResponse>(
    `/reports/overview${str ? `?${str}` : ''}`,
    {
      method: 'GET',
      token,
      fallbackError: 'تعذر تحميل التقارير',
    },
  );
}
