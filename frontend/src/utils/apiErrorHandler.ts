export class ApiRequestError extends Error {
  status: number;
  code?: string;

  constructor(status: number, code?: string) {
    super('API request failed');
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
  }
}

/**
 * Sends an API request and safely parses its JSON response.
 */
export async function apiRequest<T>(
  url: string,
  options?: RequestInit
): Promise<T> {
  let response: Response;

  try {
    response = await fetch(url, options);
  } catch {
    // Includes network failures, unavailable backend and blocked requests.
    throw new ApiRequestError(0, 'NETWORK_ERROR');
  }

  let data: any = null;

  try {
    const responseText = await response.text();
    data = responseText ? JSON.parse(responseText) : null;
  } catch {
    if (response.ok) {
      throw new ApiRequestError(response.status, 'INVALID_RESPONSE');
    }
  }

  if (!response.ok) {
    throw new ApiRequestError(
      response.status,
      typeof data?.code === 'string' ? data.code : undefined
    );
  }

  return data as T;
}

/**
 * Converts technical API errors into user-friendly messages.
 */
export function getApiErrorMessage(
  error: unknown,
  fallbackMessage: string
): string {
  if (error instanceof ApiRequestError) {
    if (error.code === 'NETWORK_ERROR') {
      return 'Unable to connect to the server. Please check your connection and try again.';
    }

    if (error.code === 'INVALID_RESPONSE') {
      return 'The server returned an unexpected response. Please try again.';
    }

    switch (error.status) {
      case 400:
        return 'Your request could not be processed. Please check your input and try again.';
      case 401:
        return 'Your session has expired. Please sign in again.';
      case 403:
        return 'You do not have permission to perform this action.';
      case 404:
        return 'The requested record could not be found or is no longer available.';
      case 409:
        return 'This record has changed. Please refresh the page and try again.';
      case 429:
        return 'Too many requests. Please wait a moment and try again.';
      case 500:
        return 'A server error occurred. Please try again later.';
      case 502:
      case 503:
      case 504:
        return 'The service is temporarily unavailable. Please try again later.';
      default:
        return fallbackMessage;
    }
  }

  if (error instanceof TypeError) {
    return 'Unable to connect to the server. Please check your connection and try again.';
  }

  return fallbackMessage;
}
