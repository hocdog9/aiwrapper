export const TOPUP_AMOUNT = 300;
export const TOPUP_MICROS = 1000000;
export const TOPUP_CURRENCY = "cad";
type TopupSession = {
  id: string;
  mode: string | null;
  payment_status: string;
  amount_total: number | null;
  amount_subtotal?: number | null;
  currency: string | null;
  metadata: Record<string, string> | null;
  client_reference_id: string | null;
};

/** Only signed Stripe webhook data may be passed here. Never fulfill a browser redirect. */
export function paidTopup(session: TopupSession) {
  if (session.mode !== "payment" || session.metadata?.purchase !== "topup" || session.payment_status !== "paid") return null;
  const userId = session.metadata.userId ?? session.client_reference_id;
  if (session.metadata.pack === "budget") {
    if (!userId || session.client_reference_id !== userId || !session.metadata.agreement ||
        session.currency !== TOPUP_CURRENCY || session.amount_subtotal !== TOPUP_AMOUNT ||
        session.metadata.micros !== String(TOPUP_MICROS)) throw new Error("Invalid usage payment.");
    return { p_user_id: userId, p_session_id: session.id };
  }
  // Older Stripe sessions can still be delivered after the new pack launches.
  const credits = Number(session.metadata.credits);
  const daily = session.metadata.pack === "daily";
  if (!userId || (session.client_reference_id && userId !== session.client_reference_id) ||
      (daily && (!session.metadata.agreement || !session.client_reference_id)) ||
      (session.amount_subtotal ?? session.amount_total) !== (daily ? 300 : 420) ||
      session.currency !== TOPUP_CURRENCY || credits !== (daily ? 30 : 100)) {
    throw new Error("Invalid top-up payment.");
  }
  return { p_user_id: userId, p_session_id: session.id, p_credits: credits };
}
