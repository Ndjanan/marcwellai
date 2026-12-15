/** Forme commune des réponses de l'API. */
export type ApiErrorCode =
  | 'unauthorized' | 'invalid_token' | 'token_expired' | 'forbidden' | 'business_not_found' | 'admin_required'
  | 'rate_limited' | 'not_found' | 'validation_error' | 'server_error'
  | (string & {});

export interface ApiErrorBody { error: { code: ApiErrorCode; message: string } }
export interface ApiOkBody<T> { data: T }
