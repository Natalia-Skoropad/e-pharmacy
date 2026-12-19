const SENSITIVE_QUERY_KEYS = new Set([
  'token',
  'accesstoken',
  'access_token',
  'refreshtoken',
  'refresh_token',
  'password',
  'email',
  'secret',
  'code',
  'resettoken',
  'reset_token',
]);

//===================================================================

const CLIENT_PII_QUERY_KEYS = new Set([
  'name',
  'clientid',
  'client_id',
  'contact',
  'email',
  'phone',
  'address',
]);

//===================================================================

const PRIVATE_ORDER_QUERY_KEYS = new Set([
  'client',
  'clientcomment',
  'comment',
]);

//===================================================================

// Admin Orders lookups may include client names, order numbers and exact
// entity identities. Keep only non-identifying filter/paging metadata in
// transport logs; redact all other values, including unexpected parameters.
const ADMIN_ORDER_LOGGABLE_QUERY_KEYS = new Set([
  'scope',
  'kind',
  'status',
  'deliverymethod',
  'paymentmethod',
  'createdbytype',
  'datefrom',
  'dateto',
  'page',
  'perpage',
]);

//===================================================================

function isAdminOrdersReadPath(pathname: string): boolean {
  return /^\/(?:api\/)?admin\/orders(?:\/options)?\/?$/.test(pathname);
}

//===================================================================

function isPrivateOrdersCollectionPath(pathname: string): boolean {
  return pathname === '/orders' || pathname === '/api/orders';
}

//===================================================================

function isPrivateClientsCollectionPath(pathname: string): boolean {
  return pathname === '/clients' || pathname === '/api/clients';
}

//===================================================================

export function redactRequestPath(path: string): string {
  try {
    const url = new URL(path, 'http://next-api.internal');
    const redactClientPii = isPrivateClientsCollectionPath(url.pathname);
    const redactPrivateOrderText = isPrivateOrdersCollectionPath(url.pathname);
    const redactAdminOrders = isAdminOrdersReadPath(url.pathname);

    url.searchParams.forEach((_value, key) => {
      const normalizedKey = key.toLowerCase();

      if (
        SENSITIVE_QUERY_KEYS.has(normalizedKey) ||
        (redactAdminOrders &&
          !ADMIN_ORDER_LOGGABLE_QUERY_KEYS.has(normalizedKey)) ||
        (redactClientPii && CLIENT_PII_QUERY_KEYS.has(normalizedKey)) ||
        (redactPrivateOrderText && PRIVATE_ORDER_QUERY_KEYS.has(normalizedKey))
      ) {
        url.searchParams.set(key, '[REDACTED]');
      }
    });

    return `${url.pathname}${url.search}`;
  } catch {
    return '[INVALID_PATH]';
  }
}
