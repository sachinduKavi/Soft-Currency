export interface SoftCurrencyOptions {
  /**
   * How long fetched rates stay fresh, in milliseconds (default 1 hour).
   * Set to 0 to fetch fresh rates on every call.
   */
  cacheTtlMs?: number;
}

export declare class SoftCurrencyError extends Error {
  name: 'SoftCurrencyError';
  /**
   * One of the API error types ('invalid-key', 'quota-reached',
   * 'unsupported-code', ...), 'network-error', 'invalid-argument',
   * or 'http-<status>'.
   */
  code: string;
  constructor(message: string, code: string);
}

export declare class SoftCurrency {
  /**
   * @param apiKey Your https://www.exchangerate-api.com API key.
   */
  constructor(apiKey: string, options?: SoftCurrencyOptions);

  /** Fetch (or return cached) conversion rates for a base currency. */
  getRates(baseCurrency: string): Promise<Record<string, number>>;

  /** Get the conversion rate from one currency to another. */
  getRate(baseCurrency: string, targetCurrency: string): Promise<number>;

  /** Convert an amount from one currency to another. */
  convert(amount: number, baseCurrency: string, targetCurrency: string): Promise<number>;

  /**
   * Convert an amount from a base currency into multiple target currencies
   * with a single API request.
   */
  convertMany(
    amount: number,
    baseCurrency: string,
    targetCurrencies: string[],
  ): Promise<Record<string, number>>;

  /** List all currency codes supported for a given base currency. */
  supportedCurrencies(baseCurrency?: string): Promise<string[]>;

  /** Drop all cached rates so the next call fetches fresh data. */
  clearCache(): void;
}
