export function createCustomerOrdersRoute(component) {
  return {
    path: "/orders",
    name: "CustomerOrders",
    component,
    props: { initialSection: "orders" },
    meta: {
      requiresCustomer: true,
    },
  };
}
