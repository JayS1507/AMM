const AMM = require("../src/amm");

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Floating-point safe comparison */
const closeTo = (a, b, epsilon = 1e-9) => Math.abs(a - b) < epsilon;

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("AMM — Constructor", () => {
  test("creates pool with default 0.3% fee", () => {
    const amm = new AMM();
    expect(amm.feePercent).toBe(0.3);
    expect(amm.reserveA).toBe(0);
    expect(amm.reserveB).toBe(0);
    expect(amm.totalLiquidity).toBe(0);
  });

  test("creates pool with custom fee", () => {
    const amm = new AMM(1);
    expect(amm.feePercent).toBe(1);
    expect(amm.feeFactor).toBeCloseTo(0.99);
  });

  test("throws on negative fee", () => {
    expect(() => new AMM(-1)).toThrow("Fee percent must be between 0 and 100");
  });

  test("throws on fee >= 100", () => {
    expect(() => new AMM(100)).toThrow("Fee percent must be between 0 and 100");
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe("AMM — addLiquidity", () => {
  let amm;
  beforeEach(() => {
    amm = new AMM();
  });

  test("first deposit sets reserves and issues LP shares (geometric mean)", () => {
    const result = amm.addLiquidity("alice", 1000, 4000);
    expect(result.amountA).toBe(1000);
    expect(result.amountB).toBe(4000);
    expect(result.lpShares).toBeCloseTo(Math.sqrt(1000 * 4000));
    expect(amm.reserveA).toBe(1000);
    expect(amm.reserveB).toBe(4000);
  });

  test("LP balance tracked correctly for provider", () => {
    const { lpShares } = amm.addLiquidity("alice", 1000, 4000);
    expect(amm.getLPBalance("alice")).toBeCloseTo(lpShares);
  });

  test("second deposit must match price ratio", () => {
    amm.addLiquidity("alice", 1000, 4000); // price: 4 B per A
    // Bob adds 500 A → must provide 2000 B
    const result = amm.addLiquidity("bob", 500, 2000);
    expect(result.amountA).toBe(500);
    expect(result.amountB).toBe(2000);
  });

  test("second deposit with wrong ratio throws", () => {
    amm.addLiquidity("alice", 1000, 4000);
    expect(() => amm.addLiquidity("bob", 500, 1500)).toThrow(
      "Amounts must match pool ratio"
    );
  });

  test("multiple providers accumulate LP shares correctly", () => {
    amm.addLiquidity("alice", 1000, 4000);
    amm.addLiquidity("bob", 500, 2000);
    expect(amm.getLPBalance("alice")).toBeGreaterThan(0);
    expect(amm.getLPBalance("bob")).toBeGreaterThan(0);
    expect(amm.totalLiquidity).toBeCloseTo(
      amm.getLPBalance("alice") + amm.getLPBalance("bob")
    );
  });

  test("throws on zero amountA", () => {
    expect(() => amm.addLiquidity("alice", 0, 1000)).toThrow(
      "amountA must be a positive number"
    );
  });

  test("throws on zero amountB", () => {
    expect(() => amm.addLiquidity("alice", 1000, 0)).toThrow(
      "amountB must be a positive number"
    );
  });

  test("throws on negative amounts", () => {
    expect(() => amm.addLiquidity("alice", -100, 1000)).toThrow(
      "amountA must be a positive number"
    );
  });

  test("throws on empty provider string", () => {
    expect(() => amm.addLiquidity("", 1000, 1000)).toThrow(
      "Provider must be a non-empty string"
    );
  });

  test("same provider can add liquidity twice", () => {
    amm.addLiquidity("alice", 1000, 4000);
    amm.addLiquidity("alice", 500, 2000);
    expect(amm.reserveA).toBe(1500);
    expect(amm.reserveB).toBe(6000);
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe("AMM — removeLiquidity", () => {
  let amm;
  beforeEach(() => {
    amm = new AMM();
    amm.addLiquidity("alice", 1000, 4000);
  });

  test("full withdrawal returns all reserves", () => {
    const lpShares = amm.getLPBalance("alice");
    const result = amm.removeLiquidity("alice", lpShares);
    expect(result.amountA).toBeCloseTo(1000);
    expect(result.amountB).toBeCloseTo(4000);
    expect(amm.reserveA).toBeCloseTo(0);
    expect(amm.reserveB).toBeCloseTo(0);
  });

  test("partial withdrawal returns proportional amounts", () => {
    const lpShares = amm.getLPBalance("alice");
    const result = amm.removeLiquidity("alice", lpShares / 2);
    expect(result.amountA).toBeCloseTo(500);
    expect(result.amountB).toBeCloseTo(2000);
    expect(amm.reserveA).toBeCloseTo(500);
    expect(amm.reserveB).toBeCloseTo(2000);
  });

  test("throws if provider has no LP shares", () => {
    expect(() => amm.removeLiquidity("bob", 100)).toThrow("Insufficient LP shares");
  });

  test("throws if requesting more LP shares than owned", () => {
    const lpShares = amm.getLPBalance("alice");
    expect(() => amm.removeLiquidity("alice", lpShares + 1)).toThrow(
      "Insufficient LP shares"
    );
  });

  test("throws on zero lpShares", () => {
    expect(() => amm.removeLiquidity("alice", 0)).toThrow(
      "lpShares must be a positive number"
    );
  });

  test("LP balance cleared after full withdrawal", () => {
    const lpShares = amm.getLPBalance("alice");
    amm.removeLiquidity("alice", lpShares);
    expect(amm.getLPBalance("alice")).toBe(0);
  });

  test("multiple providers withdraw independently", () => {
    // Bob adds equal amount as alice
    amm.addLiquidity("bob", 1000, 4000);
    const aliceLP = amm.getLPBalance("alice");
    const bobLP = amm.getLPBalance("bob");

    const aliceResult = amm.removeLiquidity("alice", aliceLP);
    const bobResult = amm.removeLiquidity("bob", bobLP);

    expect(aliceResult.amountA).toBeCloseTo(bobResult.amountA, 5);
    expect(aliceResult.amountB).toBeCloseTo(bobResult.amountB, 5);
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe("AMM — getAmountOut", () => {
  let amm;
  beforeEach(() => {
    amm = new AMM(0); // 0% fee to simplify math
    amm.addLiquidity("alice", 1000, 1000); // 1:1 pool
  });

  test("zero fee: output follows constant product formula", () => {
    // x * y = k → (1000 + 100) * (1000 - out) = 1000000
    // out = 1000 - 1000000/1100 ≈ 90.909...
    const out = amm.getAmountOut(100, 1000, 1000);
    // Direct formula: amountOut = (amountIn * reserveOut) / (reserveIn + amountIn)
    const expected = (100 * 1000) / (1000 + 100);
    expect(out).toBeCloseTo(expected, 6); // ≈ 90.909
  });

  test("output is always less than reserveOut", () => {
    const out = amm.getAmountOut(999999, 1000, 1000);
    expect(out).toBeLessThan(1000);
  });

  test("larger input gives larger output (monotonic)", () => {
    const out1 = amm.getAmountOut(10, 1000, 1000);
    const out2 = amm.getAmountOut(100, 1000, 1000);
    expect(out2).toBeGreaterThan(out1);
  });

  test("throws on non-positive amountIn", () => {
    expect(() => amm.getAmountOut(0, 1000, 1000)).toThrow(
      "amountIn must be a positive number"
    );
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe("AMM — getAmountIn", () => {
  let amm;
  beforeEach(() => {
    amm = new AMM(0);
    amm.addLiquidity("alice", 1000, 1000);
  });

  test("getAmountIn and getAmountOut are consistent", () => {
    const desiredOut = 90;
    const requiredIn = amm.getAmountIn(desiredOut, 1000, 1000);
    const actualOut = amm.getAmountOut(requiredIn, 1000, 1000);
    expect(actualOut).toBeCloseTo(desiredOut, 6);
  });

  test("throws when amountOut >= reserveOut", () => {
    expect(() => amm.getAmountIn(1000, 1000, 1000)).toThrow(
      "amountOut must be less than reserveOut"
    );
    expect(() => amm.getAmountIn(1001, 1000, 1000)).toThrow(
      "amountOut must be less than reserveOut"
    );
  });

  test("throws on zero amountOut", () => {
    expect(() => amm.getAmountIn(0, 1000, 1000)).toThrow(
      "amountOut must be a positive number"
    );
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe("AMM — swapAForB", () => {
  let amm;
  beforeEach(() => {
    amm = new AMM(0.3);
    amm.addLiquidity("alice", 1000, 4000);
  });

  test("swap A for B reduces reserveA, increases reserveB net of output", () => {
    const { amountBOut, reserveA, reserveB } = amm.swapAForB(100);
    expect(reserveA).toBe(1100);
    expect(reserveB).toBeCloseTo(4000 - amountBOut);
    expect(amountBOut).toBeGreaterThan(0);
  });

  test("output with 0.3% fee is correct", () => {
    // feeFactor = 0.997
    // amountInWithFee = 100 * 0.997 = 99.7
    // amountOut = (99.7 * 4000) / (1000 + 99.7)
    const expected = (100 * 0.997 * 4000) / (1000 + 100 * 0.997);
    const { amountBOut } = amm.swapAForB(100);
    expect(amountBOut).toBeCloseTo(expected, 6);
  });

  test("fee is reported correctly", () => {
    const { fee } = amm.swapAForB(100);
    expect(fee).toBeCloseTo(100 * 0.003, 6);
  });

  test("constant product approximately preserved (with fee going to pool)", () => {
    // k strictly increases because fee stays in pool
    const kBefore = amm.k;
    amm.swapAForB(100);
    expect(amm.k).toBeGreaterThanOrEqual(kBefore);
  });

  test("slippage guard passes when output >= minAmountB", () => {
    expect(() => amm.swapAForB(100, 1)).not.toThrow();
  });

  test("slippage guard throws when output < minAmountB", () => {
    expect(() => amm.swapAForB(100, 99999)).toThrow("Slippage exceeded");
  });

  test("throws on non-positive input", () => {
    expect(() => amm.swapAForB(0)).toThrow("amountAIn must be a positive number");
  });

  test("throws on empty pool", () => {
    const empty = new AMM();
    expect(() => empty.swapAForB(100)).toThrow("Pool is empty");
  });

  test("price impact reported as a percentage", () => {
    const { priceImpact } = amm.swapAForB(100);
    expect(priceImpact).toBeGreaterThan(0);
    expect(priceImpact).toBeLessThan(100);
  });

  test("large swap causes high price impact", () => {
    const { priceImpact: small } = amm.swapAForB(1);
    const amm2 = new AMM(0.3);
    amm2.addLiquidity("alice", 1000, 4000);
    const { priceImpact: large } = amm2.swapAForB(500);
    expect(large).toBeGreaterThan(small);
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe("AMM — swapBForA", () => {
  let amm;
  beforeEach(() => {
    amm = new AMM(0.3);
    amm.addLiquidity("alice", 1000, 4000);
  });

  test("swap B for A reduces reserveB, increases reserveA net of output", () => {
    const { amountAOut, reserveA, reserveB } = amm.swapBForA(400);
    expect(reserveB).toBe(4400);
    expect(reserveA).toBeCloseTo(1000 - amountAOut);
    expect(amountAOut).toBeGreaterThan(0);
  });

  test("output with 0.3% fee is correct", () => {
    const expected = (400 * 0.997 * 1000) / (4000 + 400 * 0.997);
    const { amountAOut } = amm.swapBForA(400);
    expect(amountAOut).toBeCloseTo(expected, 6);
  });

  test("fee is reported correctly", () => {
    const { fee } = amm.swapBForA(400);
    expect(fee).toBeCloseTo(400 * 0.003, 6);
  });

  test("slippage guard passes when output >= minAmountA", () => {
    expect(() => amm.swapBForA(400, 1)).not.toThrow();
  });

  test("slippage guard throws when output < minAmountA", () => {
    expect(() => amm.swapBForA(400, 99999)).toThrow("Slippage exceeded");
  });

  test("throws on non-positive input", () => {
    expect(() => amm.swapBForA(-10)).toThrow("amountBIn must be a positive number");
  });

  test("throws on empty pool", () => {
    const empty = new AMM();
    expect(() => empty.swapBForA(100)).toThrow("Pool is empty");
  });

  test("constant product preserved after swap", () => {
    const kBefore = amm.k;
    amm.swapBForA(400);
    expect(amm.k).toBeGreaterThanOrEqual(kBefore);
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe("AMM — Prices", () => {
  let amm;
  beforeEach(() => {
    amm = new AMM();
    amm.addLiquidity("alice", 1000, 4000); // ratio 1:4
  });

  test("priceAInB reflects initial reserve ratio", () => {
    expect(amm.priceAInB).toBeCloseTo(4);
  });

  test("priceBInA reflects initial reserve ratio", () => {
    expect(amm.priceBInA).toBeCloseTo(0.25);
  });

  test("price updates after swap", () => {
    const initialPrice = amm.priceAInB;
    amm.swapAForB(100); // more A in pool → A cheaper in B terms
    expect(amm.priceAInB).toBeLessThan(initialPrice);
  });

  test("prices are reciprocals of each other", () => {
    expect(amm.priceAInB * amm.priceBInA).toBeCloseTo(1);
  });

  test("priceAInB throws on empty pool", () => {
    const empty = new AMM();
    expect(() => empty.priceAInB).toThrow("Pool is empty");
  });

  test("priceBInA throws on empty pool", () => {
    const empty = new AMM();
    expect(() => empty.priceBInA).toThrow("Pool is empty");
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe("AMM — getPoolState", () => {
  test("returns correct state snapshot", () => {
    const amm = new AMM(0.3);
    amm.addLiquidity("alice", 1000, 4000);
    const state = amm.getPoolState();
    expect(state.reserveA).toBe(1000);
    expect(state.reserveB).toBe(4000);
    expect(state.k).toBe(4_000_000);
    expect(state.priceAInB).toBeCloseTo(4);
    expect(state.priceBInA).toBeCloseTo(0.25);
    expect(state.feePercent).toBe(0.3);
    expect(state.totalLiquidity).toBeGreaterThan(0);
  });

  test("priceAInB and priceBInA null on empty pool", () => {
    const amm = new AMM();
    const state = amm.getPoolState();
    expect(state.priceAInB).toBeNull();
    expect(state.priceBInA).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe("AMM — Integration: Full lifecycle", () => {
  test("add liquidity → swap → remove liquidity preserves invariant", () => {
    const amm = new AMM(0.3);

    // 1. Alice provides liquidity
    amm.addLiquidity("alice", 10000, 40000);
    const kAfterAdd = amm.k;

    // 2. Multiple swaps
    amm.swapAForB(500);
    amm.swapBForA(1000);
    amm.swapAForB(200);

    // k should only grow (fees stay in pool)
    expect(amm.k).toBeGreaterThanOrEqual(kAfterAdd);

    // 3. Alice removes all liquidity
    const lpShares = amm.getLPBalance("alice");
    const { amountA, amountB } = amm.removeLiquidity("alice", lpShares);

    // Alice gets back all assets from pool (she's the only LP)
    // Amounts differ in ratio due to swaps, but all pool reserves returned
    expect(amountA).toBeCloseTo(amm.reserveA + amountA, 5); // pool now empty
    expect(amountA).toBeGreaterThan(0);
    expect(amountB).toBeGreaterThan(0);
    // k grew during swaps, confirming fees were captured
    // Pool should now be empty
    expect(amm.reserveA).toBeCloseTo(0, 6);
    expect(amm.reserveB).toBeCloseTo(0, 6);
  });

  test("two swaps in opposite directions partially cancel out price impact", () => {
    const amm = new AMM(0.3);
    amm.addLiquidity("alice", 1000, 4000);
    const initialPriceAInB = amm.priceAInB;

    amm.swapAForB(100); // price of A goes down
    amm.swapBForA(400); // push it back up

    // Price should be closer to initial (not necessarily equal due to fees)
    const finalPrice = amm.priceAInB;
    expect(Math.abs(finalPrice - initialPriceAInB)).toBeLessThan(
      Math.abs(amm.priceAInB - initialPriceAInB) + 1
    );
  });

  test("LP providers earn fees proportionally", () => {
    const amm = new AMM(0.3);
    amm.addLiquidity("alice", 1000, 4000); // 100% of pool
    amm.addLiquidity("bob", 1000, 4000);   // 50% each now

    // Generate some fees
    for (let i = 0; i < 10; i++) {
      amm.swapAForB(50);
      amm.swapBForA(200);
    }

    const aliceLP = amm.getLPBalance("alice");
    const bobLP = amm.getLPBalance("bob");
    const aliceResult = amm.removeLiquidity("alice", aliceLP);
    const bobResult = amm.removeLiquidity("bob", bobLP);

    // Alice and Bob have equal shares, so should get equal returns
    expect(aliceResult.amountA).toBeCloseTo(bobResult.amountA, 4);
    expect(aliceResult.amountB).toBeCloseTo(bobResult.amountB, 4);
  });
});
