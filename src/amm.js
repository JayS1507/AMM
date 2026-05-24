/**
 * Automated Market Maker (AMM) - Constant Product Formula
 *
 * Implements the x * y = k invariant where:
 *   x = reserve of token A
 *   y = reserve of token B
 *   k = constant product
 *
 * Supports:
 *   - Add Liquidity
 *   - Remove Liquidity
 *   - Swap Token A → Token B
 *   - Swap Token B → Token A
 *   - Query price / amounts out
 */

class AMM {
  /**
   * @param {number} feePercent - fee as a percentage, e.g. 0.3 means 0.3%
   */
  constructor(feePercent = 0.3) {
    if (feePercent < 0 || feePercent >= 100) {
      throw new Error("Fee percent must be between 0 and 100");
    }
    this.reserveA = 0;
    this.reserveB = 0;
    this.totalLiquidity = 0;
    this.liquidity = {}; // address -> LP share
    this.feePercent = feePercent;
    this.feeFactor = 1 - feePercent / 100; // e.g. 0.997 for 0.3%
  }

  // ─── Internal Helpers ────────────────────────────────────────────────────

  /**
   * Constant product invariant k = reserveA * reserveB
   */
  get k() {
    return this.reserveA * this.reserveB;
  }

  _assertPositive(value, label) {
    if (typeof value !== "number" || isNaN(value) || value <= 0) {
      throw new Error(`${label} must be a positive number, got: ${value}`);
    }
  }

  _assertNonNegative(value, label) {
    if (typeof value !== "number" || isNaN(value) || value < 0) {
      throw new Error(`${label} must be >= 0, got: ${value}`);
    }
  }

  _assertPoolNotEmpty() {
    if (this.reserveA === 0 || this.reserveB === 0) {
      throw new Error("Pool is empty. Add initial liquidity first.");
    }
  }

  // ─── Liquidity ───────────────────────────────────────────────────────────

  /**
   * Add liquidity to the pool.
   * First provider sets the price; subsequent providers must match ratio.
   *
   * @param {string} provider   - identifier for the liquidity provider
   * @param {number} amountA    - amount of token A to deposit
   * @param {number} amountB    - amount of token B to deposit
   * @returns {{ lpShares, amountA, amountB, reserveA, reserveB }}
   */
  addLiquidity(provider, amountA, amountB) {
    this._assertPositive(amountA, "amountA");
    this._assertPositive(amountB, "amountB");
    if (!provider || typeof provider !== "string") {
      throw new Error("Provider must be a non-empty string");
    }

    let lpShares;

    if (this.totalLiquidity === 0) {
      // First deposit — geometric mean as initial LP shares
      lpShares = Math.sqrt(amountA * amountB);
    } else {
      // Enforce price ratio
      const expectedB = (amountA * this.reserveB) / this.reserveA;
      const tolerance = 1e-9;
      if (Math.abs(amountB - expectedB) > tolerance * Math.max(1, expectedB)) {
        throw new Error(
          `Amounts must match pool ratio. ` +
            `For ${amountA} of token A, expected ${expectedB.toFixed(6)} of token B, got ${amountB}`
        );
      }

      // LP shares proportional to contribution
      lpShares = (amountA / this.reserveA) * this.totalLiquidity;
    }

    this.reserveA += amountA;
    this.reserveB += amountB;
    this.totalLiquidity += lpShares;
    this.liquidity[provider] = (this.liquidity[provider] || 0) + lpShares;

    return {
      lpShares,
      amountA,
      amountB,
      reserveA: this.reserveA,
      reserveB: this.reserveB,
    };
  }

  /**
   * Remove liquidity from the pool.
   *
   * @param {string} provider  - identifier for the liquidity provider
   * @param {number} lpShares  - LP shares to redeem
   * @returns {{ amountA, amountB, reserveA, reserveB }}
   */
  removeLiquidity(provider, lpShares) {
    this._assertPositive(lpShares, "lpShares");
    if (!provider || typeof provider !== "string") {
      throw new Error("Provider must be a non-empty string");
    }
    const owned = this.liquidity[provider] || 0;
    if (lpShares > owned + 1e-12) {
      throw new Error(
        `Insufficient LP shares. Provider owns ${owned}, requested ${lpShares}`
      );
    }
    if (this.totalLiquidity === 0) {
      throw new Error("No liquidity in pool");
    }

    const share = lpShares / this.totalLiquidity;
    const amountA = share * this.reserveA;
    const amountB = share * this.reserveB;

    this.reserveA -= amountA;
    this.reserveB -= amountB;
    this.totalLiquidity -= lpShares;
    this.liquidity[provider] = owned - lpShares;
    if (this.liquidity[provider] < 1e-12) {
      delete this.liquidity[provider];
    }

    return {
      amountA,
      amountB,
      reserveA: this.reserveA,
      reserveB: this.reserveB,
    };
  }

  // ─── Swap ────────────────────────────────────────────────────────────────

  /**
   * Calculate output amount given input, using constant product formula with fee.
   *
   * @param {number} amountIn       - input token amount
   * @param {number} reserveIn      - reserve of input token
   * @param {number} reserveOut     - reserve of output token
   * @returns {number}              - output amount
   */
  getAmountOut(amountIn, reserveIn, reserveOut) {
    this._assertPositive(amountIn, "amountIn");
    this._assertPositive(reserveIn, "reserveIn");
    this._assertPositive(reserveOut, "reserveOut");

    // amountIn after fee
    const amountInWithFee = amountIn * this.feeFactor;
    // constant product: (reserveIn + amountInWithFee) * (reserveOut - amountOut) = k
    const amountOut =
      (amountInWithFee * reserveOut) / (reserveIn + amountInWithFee);

    return amountOut;
  }

  /**
   * Calculate required input to get a desired output amount.
   *
   * @param {number} amountOut      - desired output token amount
   * @param {number} reserveIn      - reserve of input token
   * @param {number} reserveOut     - reserve of output token
   * @returns {number}              - required input amount (before fee)
   */
  getAmountIn(amountOut, reserveIn, reserveOut) {
    this._assertPositive(amountOut, "amountOut");
    this._assertPositive(reserveIn, "reserveIn");
    this._assertPositive(reserveOut, "reserveOut");
    if (amountOut >= reserveOut) {
      throw new Error("amountOut must be less than reserveOut");
    }

    // Rearranging: amountIn = (reserveIn * amountOut) / ((reserveOut - amountOut) * feeFactor)
    const amountIn =
      (reserveIn * amountOut) / ((reserveOut - amountOut) * this.feeFactor);

    return amountIn;
  }

  /**
   * Swap token A for token B.
   *
   * @param {number} amountAIn   - amount of token A to swap
   * @param {number} minAmountB  - minimum acceptable token B (slippage guard)
   * @returns {{ amountBOut, fee, reserveA, reserveB, priceImpact }}
   */
  swapAForB(amountAIn, minAmountB = 0) {
    this._assertPositive(amountAIn, "amountAIn");
    this._assertNonNegative(minAmountB, "minAmountB");
    this._assertPoolNotEmpty();

    const amountBOut = this.getAmountOut(amountAIn, this.reserveA, this.reserveB);
    const fee = amountAIn * (this.feePercent / 100);

    if (amountBOut < minAmountB) {
      throw new Error(
        `Slippage exceeded: expected at least ${minAmountB} token B, got ${amountBOut.toFixed(6)}`
      );
    }

    const priceImpact = this._calcPriceImpact(amountAIn, this.reserveA);

    this.reserveA += amountAIn;
    this.reserveB -= amountBOut;

    return {
      amountBOut,
      fee,
      reserveA: this.reserveA,
      reserveB: this.reserveB,
      priceImpact,
    };
  }

  /**
   * Swap token B for token A.
   *
   * @param {number} amountBIn   - amount of token B to swap
   * @param {number} minAmountA  - minimum acceptable token A (slippage guard)
   * @returns {{ amountAOut, fee, reserveA, reserveB, priceImpact }}
   */
  swapBForA(amountBIn, minAmountA = 0) {
    this._assertPositive(amountBIn, "amountBIn");
    this._assertNonNegative(minAmountA, "minAmountA");
    this._assertPoolNotEmpty();

    const amountAOut = this.getAmountOut(amountBIn, this.reserveB, this.reserveA);
    const fee = amountBIn * (this.feePercent / 100);

    if (amountAOut < minAmountA) {
      throw new Error(
        `Slippage exceeded: expected at least ${minAmountA} token A, got ${amountAOut.toFixed(6)}`
      );
    }

    const priceImpact = this._calcPriceImpact(amountBIn, this.reserveB);

    this.reserveB += amountBIn;
    this.reserveA -= amountAOut;

    return {
      amountAOut,
      fee,
      reserveA: this.reserveA,
      reserveB: this.reserveB,
      priceImpact,
    };
  }

  // ─── Price Queries ───────────────────────────────────────────────────────

  /**
   * Spot price of A in terms of B (how many B per 1 A), excluding fees.
   */
  get priceAInB() {
    this._assertPoolNotEmpty();
    return this.reserveB / this.reserveA;
  }

  /**
   * Spot price of B in terms of A (how many A per 1 B), excluding fees.
   */
  get priceBInA() {
    this._assertPoolNotEmpty();
    return this.reserveA / this.reserveB;
  }

  /**
   * Price impact of a given input relative to its reserve.
   * @private
   */
  _calcPriceImpact(amountIn, reserveIn) {
    return (amountIn / (reserveIn + amountIn)) * 100; // as a percentage
  }

  // ─── Pool State ──────────────────────────────────────────────────────────

  /**
   * Returns a snapshot of the pool state.
   */
  getPoolState() {
    return {
      reserveA: this.reserveA,
      reserveB: this.reserveB,
      totalLiquidity: this.totalLiquidity,
      k: this.k,
      priceAInB: this.reserveA > 0 && this.reserveB > 0 ? this.priceAInB : null,
      priceBInA: this.reserveA > 0 && this.reserveB > 0 ? this.priceBInA : null,
      feePercent: this.feePercent,
    };
  }

  /**
   * Get LP share balance for a provider.
   */
  getLPBalance(provider) {
    return this.liquidity[provider] || 0;
  }
}

module.exports = AMM;
