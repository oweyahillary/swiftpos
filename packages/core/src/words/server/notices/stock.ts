/**
 * server.notices.stock — a product sold past its stock or below its threshold, an ingredient low or out
 * (jobs/lowStockChecker.ts): the in-app notice and the email. {marker} is the alert's own tag ("[product|branch]") —
 * kept in every language: the cloud finds the unread notice by it (dedup, and clearing it when stock arrives).
 */
import { defineWords } from '../../define';

export const NOTICE_STOCK_WORDS = defineWords('server.notices.stock', {
  // ── in-app ──
  soldBeyondTitle: 'Sold beyond stock: {product} ({branch})',
  lowTitle: 'Low stock: {product} ({branch})',
  soldBeyondMessage: '{product} {marker} at {branch} shows {quantity} — sold past recorded stock. If a transfer arrived, receive it to clear this.',
  lowMessage: { one: '{product} {marker} is down to {count} unit at {branch} (threshold: {threshold}).', other: '{product} {marker} is down to {count} units at {branch} (threshold: {threshold}).' },
  outTitle: 'Out of stock: {name} ({branch})',
  lowIngredientTitle: 'Low ingredient: {name} ({branch})',
  outMessage: '{name} {marker} is out of stock at {branch}. Reorder level: {reorder}.',
  lowIngredientMessage: '{name} {marker} is at {current} at {branch} (reorder level: {reorder}).',

  // ── email ──
  soldBeyondSubject: '🚨 Sold beyond stock — {product} ({branch})',
  lowSubject: '⚠️ Low stock alert — {product} ({branch})',
  outSubject: '⚠️ Out of stock — {name} ({branch})',
  lowIngredientSubject: '⚠️ Low ingredient — {name} ({branch})',
  soldBeyondHeading: 'Sold beyond stock',
  lowHeading: 'Low stock alert',
  soldBeyondSub: 'This item sold past its recorded stock. If a transfer arrived, receive it to clear this.',
  lowSub: 'Action may be needed to avoid running out.',
  currentStock: 'Current stock',
  thresholdIs: 'threshold: {threshold}',
  reorderAt: 'reorder at: {reorder}',
  viewInventory: 'View inventory →',
  viewIngredients: 'View ingredients →',
  outHeading: 'Ingredient out of stock',
  lowIngredientHeading: 'Low ingredient alert',
  restock: 'Place a purchase order to restock.',
  footerOwner: 'Sent by ZapTill · You\'re receiving this because you own {business}',
  footer: 'Sent by ZapTill · {business}',
  yourBusiness: 'Your business',
  unknownProduct: 'Unknown product',
  unknownIngredient: 'Unknown ingredient',
  branch: 'branch',
});
