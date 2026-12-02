import { createRouter, createWebHistory } from "vue-router";

/* CUSTOMER */

import Home from "../pages/Home.vue";
import Dresses from "../pages/Dresses.vue";
import Sarees from "../pages/Sarees.vue";
import CustomisedDresses from "../pages/CustomisedDresses.vue";
import Login from "../pages/Login.vue";
import About from "../pages/About.vue";
import Contact from "../pages/Contact.vue";
import Cart from "../pages/Cart.vue";
import Checkout from "../pages/Checkout.vue";
import OrderConfirmation from "../pages/PaymentSuccess.vue";
import Wishlist from "../pages/Wishlist.vue";
import Account from "../pages/Account.vue";
import KidsWear from "../pages/KidsWear.vue";

/* PRODUCT */

import ProductDetails from "../components/ProductDetails.vue";

/* ADMIN */

import Admin from "../pages/Admin.vue";
import Dashboard from "../pages/Admin/Dashboard.vue";
import Products from "../pages/Admin/Products.vue";
import Orders from "../pages/Admin/Orders.vue";
import Customers from "../pages/Admin/Customers.vue";
import CustomOrders from "../pages/Admin/Custom Orders.vue";
import StyleStories from "../pages/Admin/StyleStories.vue";
import ContactMessages from "../pages/Admin/ContactMessages.vue";
import { authorizeRoute } from "../services/auth.js";
import { createCustomerOrdersRoute } from "./customerOrdersRoute.js";

/* ROUTER */

const router = createRouter({
  history: createWebHistory(),

  routes: [
    /* CUSTOMER */

    {
      path: "/",
      name: "Home",
      component: Home,
    },

    {
      path: "/dresses",
      name: "Dresses",
      component: Dresses,
    },

    {
      path: "/sarees",
      name: "Sarees",
      component: Sarees,
    },

    {
      path: "/kids-wear",
      name: "KidsWear",
      component: KidsWear,
    },

    {
      path: "/customised-dresses",
      name: "CustomisedDresses",
      component: CustomisedDresses,
    },

    /* PRODUCT DETAILS */

    {
      path: "/product/:id",
      name: "ProductDetails",
      component: ProductDetails,
    },

    {
      path: "/login",
      name: "Login",
      component: Login,
    },

    {
      path: "/about",
      name: "About",
      component: About,
    },

    {
      path: "/contact",
      name: "Contact",
      component: Contact,
    },

    {
      path: "/cart",
      name: "Cart",
      component: Cart,
    },

    {
      path: "/checkout",
      name: "Checkout",
      component: Checkout,
    },

    {
      path: "/order-confirmation",
      name: "OrderConfirmation",
      component: OrderConfirmation,
    },

    {
      path: "/wishlist",
      name: "Wishlist",
      component: Wishlist,
    },

    {
      path: "/account",
      name: "Account",
      component: Account,
      meta: {
        requiresCustomer: true,
      },
    },
    createCustomerOrdersRoute(Account),

    /* ADMIN LOGIN */

    {
      path: "/admin",
      name: "AdminLogin",
      component: Admin,
    },
    {
      path: "/admin/contact-messages",
      component: ContactMessages,
      meta: {
        requiresAdmin: true,
      },
    },

    /* ADMIN DASHBOARD */

    {
      path: "/admin/dashboard",
      name: "AdminDashboard",
      component: Dashboard,
      meta: {
        requiresAdmin: true,
      },
    },

    /* ADMIN PRODUCTS */

    {
      path: "/admin/products",
      name: "AdminProducts",
      component: Products,
      meta: {
        requiresAdmin: true,
      },
    },

    /* ADMIN ORDERS */

    {
      path: "/admin/orders",
      name: "AdminOrders",
      component: Orders,
      meta: {
        requiresAdmin: true,
      },
    },

    /* ADMIN STYLE STORIES */

    {
      path: "/admin/style-stories",
      name: "AdminStyleStories",
      component: StyleStories,
      meta: {
        requiresAdmin: true,
      },
    },

    /* ADMIN CUSTOMERS */

    {
      path: "/admin/customers",
      name: "AdminCustomers",
      component: Customers,
      meta: {
        requiresAdmin: true,
      },
    },

    /* ADMIN CUSTOM ORDERS */

    {
      path: "/admin/custom-orders",
      name: "AdminCustomOrders",
      component: CustomOrders,
      meta: {
        requiresAdmin: true,
      },
    },
  ],
});

router.beforeEach((to) => authorizeRoute(to));

export default router;
