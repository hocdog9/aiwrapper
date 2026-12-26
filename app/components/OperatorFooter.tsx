import { BUSINESS_DETAILS, COPYRIGHT } from "@/lib/legal";

export function OperatorFooter({ className }: { className: string }) {
  return <footer className={className}>
    <p>{COPYRIGHT}</p>
    <a href={`mailto:${BUSINESS_DETAILS.supportContact}`}>{BUSINESS_DETAILS.supportContact}</a>
  </footer>;
}
