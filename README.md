# AMM — Automated Market Maker

A pure JavaScript implementation of a **Constant Product Automated Market Maker** (AMM), modelled after Uniswap v2's `x * y = k` invariant.

---

## Table of Contents

- [Concept](#concept)
- [Architecture](#architecture)
- [Instructions Implemented](#instructions-implemented)
- [Getting Started](#getting-started)
- [Running Tests](#running-tests)
- [API Reference](#api-reference)
- [Design Decisions](#design-decisions)

---

## Concept

An AMM is a type of decentralised exchange that uses a mathematical formula to price assets instead of an order book.

This implementation uses the **constant product formula**:

```
x * y = k
```

Where:
- `x` = reserve of Token A
- `y` = reserve of Token B
- `k` = constant that must be maintained after every trade (grows slightly with each swap due to fees)

The price of each token is determined purely by the ratio of reserves. Traders interact directly with the pool; liquidity providers (LPs) deposit both tokens and earn a share of trading fees.

---

## Architecture

```
amm-project/
├── src/
│   └── amm.js          # Core AMM implementation
├── tests/
│   └── amm.test.js     # Comprehensive Jest test suite (57 tests)
├── package.json
└── README.md
```

---

## Instructions Implemented

| Instruction | Method | Description |
|---|---|---|
| Add Liquidity | `addLiquidity(provider, amountA, amountB)` | Deposit tokens into pool, receive LP shares |
| Remove Liquidity | `removeLiquidity(provider, lpShares)` | Burn LP shares, receive proportional tokens |
| Swap A → B | `swapAForB(amountAIn, minAmountB?)` | Trade token A for token B |
| Swap B → A | `swapBForA(amountBIn, minAmountA?)` | Trade token B for token A |
| Quote (exact in) | `getAmountOut(amountIn, reserveIn, reserveOut)` | How much out for a given input? |
| Quote (exact out) | `getAmountIn(amountOut, reserveIn, reserveOut)` | How much in to get a desired output? |
| Spot Price A→B | `priceAInB` | Current price of A in units of B |
| Spot Price B→A | `priceBInA` | Current price of B in units of A |
| Pool State | `getPoolState()` | Snapshot of all pool parameters |
| LP Balance | `getLPBalance(provider)` | Query a provider's LP share balance |

---

## Getting Started

### Prerequisites

- Node.js v16+
- npm

### Install

```bash
git clone <your-repo-url>
cd amm-project
npm install
```

---

## Running Tests

```bash
npm test
```

Expected output:

```
PASS tests/amm.test.js
  AMM — Constructor (4 tests)
  AMM — addLiquidity (10 tests)
  AMM — removeLiquidity (7 tests)
  AMM — getAmountOut (4 tests)
  AMM — getAmountIn (3 tests)
  AMM — swapAForB (10 tests)
  AMM — swapBForA (8 tests)
  AMM — Prices (6 tests)
  AMM — getPoolState (2 tests)
  AMM — Integration: Full lifecycle (3 tests)

Tests: 57 passed, 57 total
```

---

## API Reference

### `new AMM(feePercent = 0.3)`

Creates a new AMM pool.

- `feePercent` — trading fee as a percentage (e.g. `0.3` = 0.3%). Must be in `[0, 100)`.

---

### `addLiquidity(provider, amountA, amountB)`

Deposits tokens into the pool and mints LP shares.

- **First deposit** sets the price (any ratio accepted). LP shares = `√(amountA × amountB)`.
- **Subsequent deposits** must match the existing price ratio exactly.

Returns `{ lpShares, amountA, amountB, reserveA, reserveB }`.

---

### `removeLiquidity(provider, lpShares)`

Burns LP shares and returns proportional tokens.

Returns `{ amountA, amountB, reserveA, reserveB }`.

---

### `swapAForB(amountAIn, minAmountB = 0)`

Swaps token A for token B with fee applied to input.

- `minAmountB` — slippage guard (throws if output < this value).

Returns `{ amountBOut, fee, reserveA, reserveB, priceImpact }`.

---

### `swapBForA(amountBIn, minAmountA = 0)`

Swaps token B for token A with fee applied to input.

Returns `{ amountAOut, fee, reserveA, reserveB, priceImpact }`.

---

### `getAmountOut(amountIn, reserveIn, reserveOut)`

Pure calculation: how many tokens out for a given input (accounting for fees).

Formula: `amountOut = (amountIn × feeFactor × reserveOut) / (reserveIn + amountIn × feeFactor)`

---

### `getAmountIn(amountOut, reserveIn, reserveOut)`

Pure calculation: how many tokens in to get an exact output.

---

### `priceAInB` / `priceBInA`

Read-only spot prices based on current reserve ratio (no fee applied).

---

### `getPoolState()`

Returns a full snapshot: `{ reserveA, reserveB, totalLiquidity, k, priceAInB, priceBInA, feePercent }`.

---

### `getLPBalance(provider)`

Returns the LP share balance for a given provider identifier.

---

## Design Decisions

### Constant Product Formula
Chose `x * y = k` (Uniswap v2 model) as it is the canonical AMM design covered in the course material.

### Fee Mechanism
Fees are taken from the **input** before applying the swap formula. This means the fee stays in the pool, incrementally growing `k` with each trade — rewarding LPs over time.

### LP Share Issuance
- First deposit uses the **geometric mean** (`√(amountA × amountB)`) to prevent manipulation of initial share price.
- Subsequent deposits issue shares proportional to the existing pool size.

### Slippage Protection
Both swap methods accept an optional `min` parameter. If the actual output falls below this threshold, the transaction reverts. This mirrors how production AMMs protect traders from sandwich attacks and price movements.

### Precision
All math uses JavaScript's native 64-bit floating point. For production use, this should be replaced with a BigInt or fixed-point library to avoid rounding errors.
