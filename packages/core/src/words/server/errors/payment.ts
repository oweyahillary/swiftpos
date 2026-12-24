/**
 * server.errors.payment — the cloud's refusals of a payment: the amounts not adding up, M-Pesa (the prompt on the
 * customer's phone, routes/mpesa.ts), a Paybill / Till payment taken by another POS (lib/c2b.ts), and a discount or
 * promo code (routes/discounts.ts). Keys and English as in ./sale.ts.
 */
import { defineWords } from '../../define';

export const ERR_PAYMENT_WORDS = defineWords('server.errors.payment', {
  'PAYMENT_REQUIRED': 'At least one payment leg is required',
  'PAYMENT_MISMATCH': 'Payment legs sum to {paid} but the amount due is {due} (total {total} + tip {tip}{fee}).',
  // ── M-Pesa prompt (STK push) ──
  'NOT_CONFIGURED': 'M-Pesa is not set up for this branch. The owner adds it in Settings › Business › Integrations › M-Pesa (STK push).',
  'NO_MPESA_LEG': 'No M-Pesa payment leg found for that order',
  'ALREADY_PAID': 'This M-Pesa payment has already been completed',
  'NOT_WAITING': 'No M-Pesa payment awaiting collection on that order',
  'BAD_AMOUNT.mpesaMin': 'Payment amount must be at least KES 1',
  'BAD_AMOUNT.mpesa': 'The amount must be 1 to 250,000 shillings.',
  'BAD_PHONE': 'Enter a Kenyan mobile number (07XX / 01XX).',
  'BAD_PHONE.stk': 'Invalid Kenyan phone number: {phone}',
  'STK_FAILED': 'M-Pesa STK push failed',
  // ── a Paybill / Till payment matched to a sale ──
  'NOT_FOUND.c2b': 'That payment is not in this branch\'s list.',
  'USED': 'That payment is already on another sale.',
  'TAKEN': 'Another POS has just taken that payment for its bill.',
  // ── discounts and promo codes ──
  'DISCOUNT_INACTIVE': 'Discount not found or inactive',
  'DISCOUNT_EXPIRED': 'This discount has expired',
  'DISCOUNT_USED_UP': 'This discount has reached its usage limit',
  'DISCOUNT_MIN_ORDER': 'Minimum order value for this discount is {amount}',
  'PROMO_LOCKED': 'Too many wrong promo codes — try again in 15 minutes.',
});
