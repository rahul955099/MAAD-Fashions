import { frontendBaseUrl, type MailMessage } from '../mail/mail.service';

type OrderForEmail = {
  orderNumber: string;
  status: string;
  shippingName: string;
  shippingEmail: string;
  totalAmount: unknown;
  address: string;
  city: string;
  state: string;
  postalCode: string;
  items: Array<{
    quantity: number;
    price: unknown;
    size?: string | null;
    product?: { name?: string | null } | null;
  }>;
};

const rupees = (value: unknown) =>
  `Rs. ${Number(value ?? 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const STATUS_TEXT: Record<string, string> = {
  CONFIRMED: 'has been confirmed',
  PROCESSING: 'is being prepared',
  SHIPPED: 'has been shipped',
  DELIVERED: 'has been delivered',
  CANCELLED: 'has been cancelled',
  PENDING: 'is pending',
};

function itemLines(order: OrderForEmail) {
  return order.items.map((item) => {
    const size = item.size ? ` (size ${item.size})` : '';
    return `- ${item.product?.name ?? 'Product'}${size} x ${item.quantity}: ${rupees(
      Number(item.price) * item.quantity,
    )}`;
  });
}

/** Order confirmation e-mail (Cash on Delivery: nothing has been paid). */
export function orderPlacedEmail(order: OrderForEmail): MailMessage {
  return {
    to: order.shippingEmail,
    subject: `MAAD Fashions order ${order.orderNumber} received`,
    text: [
      `Hello ${order.shippingName},`,
      '',
      `Thank you for your order ${order.orderNumber}. We will confirm it shortly.`,
      '',
      ...itemLines(order),
      '',
      `Total: ${rupees(order.totalAmount)} - Cash on Delivery (pay when it arrives).`,
      `Delivery address: ${order.address}, ${order.city}, ${order.state} ${order.postalCode}`,
      '',
      `Track your order: ${frontendBaseUrl()}/account`,
    ].join('\n'),
  };
}

export function orderStatusEmail(
  order: OrderForEmail,
  { byCustomer = false }: { byCustomer?: boolean } = {},
): MailMessage {
  const what = STATUS_TEXT[order.status] ?? `is now ${order.status}`;
  const lines = [
    `Hello ${order.shippingName},`,
    '',
    `Your MAAD Fashions order ${order.orderNumber} ${what}.`,
  ];
  if (order.status === 'CANCELLED') {
    lines.push(
      byCustomer
        ? 'You cancelled this order. Nothing was charged (Cash on Delivery).'
        : 'Nothing was charged (Cash on Delivery). Contact us if you have questions.',
    );
  }
  lines.push('', `Order details: ${frontendBaseUrl()}/account`);
  return {
    to: order.shippingEmail,
    subject: `MAAD Fashions order ${order.orderNumber} update`,
    text: lines.join('\n'),
  };
}
