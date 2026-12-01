import Decimal from 'decimal.js';

/** Decimal instance used by every rule in the domain engine. */
export const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
export type Dec = InstanceType<typeof D>;
export type DecimalInput = Dec | string | number;

export const MONEY_DP = 2;
export const QTY_DP = 3;

export const dec = (value: DecimalInput): Dec => new D(value);

/** BR-14: money is rounded to 2 decimals at storage. */
export const roundMoney = (value: DecimalInput): string => dec(value).toFixed(MONEY_DP);

/** BR-14: quantities are rounded to 3 decimals at storage. */
export const roundQty = (value: DecimalInput): string => dec(value).toFixed(QTY_DP);
