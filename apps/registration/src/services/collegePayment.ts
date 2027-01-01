// Future college gateway entry point. Request an order from our backend only
// after it revalidates eligibility and computes the amount. Never accept a
// browser total, send a PDF here, or infer payment success from navigation.
export function beginCollegePayment(): string {
  return 'Payment gateway integration is currently pending. Online payments will be available soon.';
}
