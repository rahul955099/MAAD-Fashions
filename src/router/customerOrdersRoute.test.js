import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createMemoryHistory, createRouter } from "vue-router";
import { authorizeRoute } from "../services/auth.js";
import { createCustomerOrdersRoute } from "./customerOrdersRoute.js";

const accountComponent = { name: "Account" };
const loginComponent = { name: "Login" };

function createTestRouter(authentication) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      createCustomerOrdersRoute(accountComponent),
      { path: "/login", name: "Login", component: loginComponent },
      {
        path: "/admin/orders",
        name: "AdminOrders",
        component: {},
        meta: { requiresAdmin: true },
      },
    ],
  });

  router.beforeEach((to) => authorizeRoute(to, authentication));
  return router;
}

describe("customer order history route", () => {
  it("resolves /orders to the account order panel and requires customer auth", async () => {
    const contexts = [];
    const router = createTestRouter({
      restoreSession: async (context) => {
        contexts.push(context);
        return {
          status: "authenticated",
          hasToken: true,
          user: { role: "CUSTOMER" },
        };
      },
    });

    await router.push("/orders");

    assert.equal(router.currentRoute.value.name, "CustomerOrders");
    assert.equal(
      router.currentRoute.value.matched[0].components.default,
      accountComponent,
    );
    assert.deepEqual(router.currentRoute.value.matched[0].props.default, {
      initialSection: "orders",
    });
    assert.equal(router.currentRoute.value.meta.requiresCustomer, true);
    assert.deepEqual(contexts, ["customer"]);
    assert.equal(router.resolve("/admin/orders").name, "AdminOrders");
  });

  it("redirects unauthenticated order-history navigation to customer login", async () => {
    const router = createTestRouter({
      restoreSession: async (context) => {
        assert.equal(context, "customer");
        return { status: "anonymous", hasToken: false, user: null };
      },
    });

    await router.push("/orders");

    assert.equal(router.currentRoute.value.name, "Login");
    assert.deepEqual(router.currentRoute.value.query, { redirect: "/orders" });
  });
});
