'use strict';

const API_BASE_URL = 'https://v6.exchangerate-api.com/v6';

const ERROR_MESSAGES = {
  'unsupported-code': 'The supplied currency code is not supported.',
  'malformed-request': 'The request to the exchange rate API was malformed.',
  'invalid-key': 'The supplied API key is not valid.',
  'inactive-account': 'Your API account is inactive (email address not confirmed).',
  'quota-reached': 'Your API account has reached its request quota.',
};

/** Error thrown for any failure while talking to the exchange rate API. */
class SoftCurrencyError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'SoftCurrencyError';
    this.code = code;
  }
}

function normalizeCode(code, label) {
  if (typeof code !== 'string' || !/^[A-Za-z]{3}$/.test(code.trim())) {
    throw new SoftCurrencyError(
      `${label} must be a 3-letter ISO 4217 currency code, got: ${JSON.stringify(code)}`,
      'invalid-argument',
    );
  }
  return code.trim().toUpperCase();
}

function assertAmount(amount) {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) {
    throw new SoftCurrencyError(
      `amount must be a finite number, got: ${JSON.stringify(amount)}`,
      'invalid-argument',
    );
  }
}

class SoftCurrency {
  #apiKey;
  #cacheTtlMs;
  #cache = new Map(); // base currency -> { rates, fetchedAt }

  /**
   * @param {string} apiKey - Your https://www.exchangerate-api.com API key.
   * @param {object} [options]
   * @param {number} [options.cacheTtlMs=3600000] - How long fetched rates stay
   *   fresh (default 1 hour). Set to 0 to fetch fresh rates on every call.
   */
  constructor(apiKey, options = {}) {
    if (typeof apiKey !== 'string' || apiKey.trim() === '') {
      throw new SoftCurrencyError('An API key is required.', 'invalid-argument');
    }
    this.#apiKey = apiKey.trim();
    this.#cacheTtlMs = options.cacheTtlMs ?? 3_600_000;
  }

  /**
   * Fetch (or return cached) conversion rates for a base currency.
   * @param {string} baseCurrency - e.g. 'USD'
   * @returns {Promise<Record<string, number>>} Map of currency code to rate.
   */
  async getRates(baseCurrency) {
    const base = normalizeCode(baseCurrency, 'baseCurrency');
    const cached = this.#cache.get(base);
    if (cached && Date.now() - cached.fetchedAt < this.#cacheTtlMs) {
      return cached.rates;
    }

    let response;
    try {
      response = await fetch(`${API_BASE_URL}/${this.#apiKey}/latest/${base}`);
    } catch (cause) {
      throw new SoftCurrencyError(
        `Network error while fetching rates for ${base}: ${cause.message}`,
        'network-error',
      );
    }

    let data;
    try {
      data = await response.json();
    } catch {
      data = {};
    }

    if (!response.ok || data.result !== 'success') {
      const errorType = data['error-type'] || `http-${response.status}`;
      const message = ERROR_MESSAGES[errorType]
        || `Exchange rate API request failed (${errorType}).`;
      throw new SoftCurrencyError(message, errorType);
    }

    this.#cache.set(base, { rates: data.conversion_rates, fetchedAt: Date.now() });
    return data.conversion_rates;
  }

  /**
   * Get the conversion rate from one currency to another.
   * @param {string} baseCurrency - e.g. 'USD'
   * @param {string} targetCurrency - e.g. 'EUR'
   * @returns {Promise<number>}
   */
  async getRate(baseCurrency, targetCurrency) {
    const target = normalizeCode(targetCurrency, 'targetCurrency');
    const rates = await this.getRates(baseCurrency);
    const rate = rates[target];
    if (rate === undefined) {
      throw new SoftCurrencyError(
        `Currency code ${target} was not found in the returned rates.`,
        'unsupported-code',
      );
    }
    return rate;
  }

  /**
   * Convert an amount from one currency to another.
   * @param {number} amount
   * @param {string} baseCurrency - e.g. 'USD'
   * @param {string} targetCurrency - e.g. 'EUR'
   * @returns {Promise<number>}
   */
  async convert(amount, baseCurrency, targetCurrency) {
    assertAmount(amount);
    const rate = await this.getRate(baseCurrency, targetCurrency);
    return amount * rate;
  }

  /**
   * Convert an amount from a base currency into multiple target currencies
   * with a single API request.
   * @param {number} amount
   * @param {string} baseCurrency - e.g. 'USD'
   * @param {string[]} targetCurrencies - e.g. ['EUR', 'GBP', 'JPY']
   * @returns {Promise<Record<string, number>>} Map of currency code to converted amount.
   */
  async convertMany(amount, baseCurrency, targetCurrencies) {
    assertAmount(amount);
    if (!Array.isArray(targetCurrencies) || targetCurrencies.length === 0) {
      throw new SoftCurrencyError(
        'targetCurrencies must be a non-empty array of currency codes.',
        'invalid-argument',
      );
    }
    const targets = targetCurrencies.map((c) => normalizeCode(c, 'targetCurrencies[]'));
    const rates = await this.getRates(baseCurrency);

    const result = {};
    for (const target of targets) {
      const rate = rates[target];
      if (rate === undefined) {
        throw new SoftCurrencyError(
          `Currency code ${target} was not found in the returned rates.`,
          'unsupported-code',
        );
      }
      result[target] = amount * rate;
    }
    return result;
  }

  /**
   * List all currency codes supported for a given base currency.
   * @param {string} [baseCurrency='USD']
   * @returns {Promise<string[]>}
   */
  async supportedCurrencies(baseCurrency = 'USD') {
    return Object.keys(await this.getRates(baseCurrency));
  }

  /** Drop all cached rates so the next call fetches fresh data. */
  clearCache() {
    this.#cache.clear();
  }
}

module.exports = { SoftCurrency, SoftCurrencyError };
