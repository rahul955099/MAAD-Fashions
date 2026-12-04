// Customer policy pages (shipping, returns, privacy, terms).
//
// Every section is either:
//   "confirmed" - describes how this website actually works today (checked
//                 against the code: COD only, cancellation rules, emails...);
//   "pending"   - a business or legal policy MAAD Fashions has not yet
//                 confirmed. These sections say so plainly and point the
//                 customer to the Contact page; they make no promises.
//
// Do not turn a pending section into a promise (delivery days, return
// windows, refunds, fees, company details) until the owner confirms it.

export const SECTION_STATUS = Object.freeze({
  CONFIRMED: "confirmed",
  PENDING: "pending",
});

const C = SECTION_STATUS.CONFIRMED;
const P = SECTION_STATUS.PENDING;

export const PENDING_NOTE =
  "This part of our policy is being finalised by MAAD Fashions. Until it is published, please contact us before ordering if it matters for your purchase.";

const CANCELLATION = {
  id: "cancellation",
  heading: "Cancelling an order",
  status: C,
  body: [
    "You can cancel an order yourself from My Orders in your account while its status is Pending or Confirmed. Once an order is being processed or has been shipped, it can no longer be cancelled online. Please contact us instead.",
  ],
};

export const POLICIES = Object.freeze([
  {
    slug: "shipping-policy",
    path: "/shipping-policy",
    routeName: "ShippingPolicy",
    title: "Shipping Policy",
    linkLabel: "Shipping & Delivery",
    intro:
      "How orders placed on the MAAD Fashions website are confirmed, paid for and delivered.",
    sections: [
      {
        id: "placing-an-order",
        heading: "Placing an order",
        status: C,
        body: [
          "Orders are placed on this website and paid by cash on delivery (COD). Online payment is not available at present.",
          "After you place an order you receive an order number. You can follow its status under My Orders in your account, and we email order updates to the address on your account.",
        ],
      },
      {
        id: "order-total",
        heading: "Order total",
        status: C,
        body: [
          "Prices are in Indian Rupees (INR). The order total is confirmed by our server when you place the order and is shown on your order confirmation. Our checkout does not add a separate shipping charge, tax line or discount to that total.",
        ],
      },
      {
        id: "delivery-areas-and-timelines",
        heading: "Delivery areas and timelines",
        status: P,
        body: [
          "Which locations we deliver to, and how long delivery takes, are being confirmed. The pincode check on a product page does not confirm that we deliver to that pincode.",
        ],
      },
      {
        id: "shipping-charges",
        heading: "Shipping charges for particular locations",
        status: P,
        body: [
          "Whether any delivery charge applies to particular locations or order types is being confirmed.",
        ],
      },
      {
        id: "custom-orders",
        heading: "Custom orders",
        status: P,
        body: [
          "Customised dresses are made after we discuss your request with you. Making and delivery times for custom orders are agreed with you directly and are not yet covered by a published policy.",
        ],
      },
      CANCELLATION,
    ],
  },
  {
    slug: "returns-policy",
    path: "/returns-policy",
    routeName: "ReturnsPolicy",
    title: "Returns & Exchange Policy",
    linkLabel: "Returns & Exchanges",
    intro: "Cancelling, returning or exchanging an order from MAAD Fashions.",
    sections: [
      CANCELLATION,
      {
        id: "returns",
        heading: "Returns",
        status: P,
        body: [
          "Whether returns are accepted, the time limit for asking, and the condition items must be in are being confirmed.",
        ],
      },
      {
        id: "exchanges",
        heading: "Size and item exchanges",
        status: P,
        body: [
          "Whether an item can be exchanged for another size or product is being confirmed. Please check the sizes offered for each product, and the size guide where one is shown, before ordering.",
        ],
      },
      {
        id: "refunds",
        heading: "Refunds",
        status: P,
        body: [
          "Orders are paid by cash on delivery. How and when any refund would be paid is being confirmed.",
        ],
      },
      {
        id: "custom-made-items",
        heading: "Customised and made-to-measure items",
        status: P,
        body: [
          "Whether customised or made-to-measure items can be returned or exchanged is being confirmed.",
        ],
      },
      {
        id: "how-to-ask",
        heading: "How to ask about a return or exchange",
        status: C,
        body: [
          "Contact us through the Contact page with your order number and a short description. We will reply by email.",
        ],
      },
    ],
  },
  {
    slug: "privacy-policy",
    path: "/privacy-policy",
    routeName: "PrivacyPolicy",
    title: "Privacy Policy",
    linkLabel: "Privacy Policy",
    intro:
      "What information the MAAD Fashions website collects, why, and how it is protected.",
    sections: [
      {
        id: "information-we-collect",
        heading: "Information we collect",
        status: C,
        body: ["We collect only what you give us or what is needed to run your account and orders:"],
        items: [
          "Account details: your name, email address and, if you give it, your phone number.",
          "Delivery addresses you save or enter at checkout.",
          "Your orders and their status history.",
          "Sign-in records: the time, IP address and browser or device description of sign-ins, used to protect accounts.",
          "Messages you send through the Contact page.",
          "Custom order requests, including any measurements and preferences you describe.",
          "Photos, videos and details you choose to submit for Style Stories.",
        ],
      },
      {
        id: "how-we-use-it",
        heading: "How we use it",
        status: C,
        body: [
          "We use this information to create and secure your account, process and deliver your orders, send you order updates by email, reply to your messages, and handle custom order requests.",
        ],
      },
      {
        id: "payments",
        heading: "Payments",
        status: C,
        body: [
          "Orders are paid by cash on delivery. This website does not ask for or store card, UPI or bank details.",
        ],
      },
      {
        id: "security",
        heading: "Keeping your information safe",
        status: C,
        body: [
          "Passwords are never stored as plain text; we keep only a secure one-way hash. Access to store administration is limited to authorised staff, and their actions are recorded.",
        ],
      },
      {
        id: "browser-storage",
        heading: "Information stored in your browser",
        status: C,
        body: [
          "Your bag, your wishlist (when you are not signed in) and your sign-in session are kept in your browser's storage so they are there when you return. This website does not use advertising or analytics trackers.",
        ],
      },
      {
        id: "service-providers",
        heading: "Service providers",
        status: C,
        body: [
          "We use trusted providers to host the website, store product and Style Stories photos and videos, and send emails. They handle information only to provide those services to us.",
        ],
      },
      {
        id: "retention-and-deletion",
        heading: "How long we keep information, and deleting your account",
        status: P,
        body: [
          "How long information is kept, and how to ask for your account and data to be deleted, are being confirmed. Until then, contact us through the Contact page with any request about your data.",
        ],
      },
      {
        id: "grievance-contact",
        heading: "Grievance contact",
        status: P,
        body: [
          "The name and contact details of the person handling privacy complaints are being confirmed.",
        ],
      },
    ],
  },
  {
    slug: "terms-and-conditions",
    path: "/terms-and-conditions",
    routeName: "TermsAndConditions",
    title: "Terms & Conditions",
    linkLabel: "Terms & Conditions",
    intro: "The terms for using the MAAD Fashions website and ordering from it.",
    sections: [
      {
        id: "about-these-terms",
        heading: "About these terms",
        status: P,
        body: [
          "The full terms, including the legal name and address of the business behind MAAD Fashions, are being finalised. The sections below describe how ordering on this website works today.",
        ],
      },
      {
        id: "products-and-prices",
        heading: "Products and prices",
        status: C,
        body: [
          "Prices are shown in Indian Rupees (INR). When you place an order, our server checks the current price and stock of each item, and the order uses the current price. If an item is no longer available, checkout tells you before the order is placed. Some products are offered in sizes; you can only order a size the product is offered in.",
        ],
      },
      {
        id: "orders",
        heading: "Orders",
        status: C,
        body: [
          "An order is placed when checkout shows your order number. We may pause new orders for a time; checkout will say so when that happens.",
        ],
      },
      {
        id: "payment",
        heading: "Payment",
        status: C,
        body: ["Orders are paid by cash on delivery (COD)."],
      },
      CANCELLATION,
      {
        id: "your-account",
        heading: "Your account",
        status: C,
        body: [
          "You need an account to place an order. Please keep your password private. You can reset a forgotten password from the sign-in page.",
        ],
      },
      {
        id: "liability-and-law",
        heading: "Liability, disputes and governing law",
        status: P,
        body: [
          "These parts of the terms are being finalised with MAAD Fashions.",
        ],
      },
    ],
  },
]);

export function findPolicy(slug) {
  return POLICIES.find((policy) => policy.slug === slug) ?? null;
}

export function hasPendingSections(policy) {
  return Boolean(policy?.sections?.some((section) => section.status === P));
}
