// Future college gateway entry point. Request an order from our backend only
// after it revalidates eligibility and computes the amount. Never accept a
// browser total, send a PDF here, or infer payment success from navigation.
export function beginCollegePayment(): string {
  return 'Payment gateway integration is currently pending. Online payments will be available soon.';
}

// Future handoff contract only. Keep the draft in the opener and submit an
// opaque server order reference to a same-origin redirect route in a new tab.
// The original tab monitors authenticated server status, including on refocus.
export interface CollegePaymentHandoff {
  readonly orderReference: string;
  readonly redirectPath: `/api/${string}`;
  readonly target: '_blank';
  readonly rel: 'noopener noreferrer';
}
