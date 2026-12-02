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

/* ADMIN (loaded on demand so customers never download admin code) */

import Admin from "../pages/Admin.vue";
const SetupAccount = () => import("../pages/Admin/SetupAccount.vue");
const Overview = () => import("../pages/Admin/Overview.vue");
const Storefront = () => import("../pages/Admin/Storefront.vue");
const Team = () => import("../pages/Admin/Team.vue");
const Roles = () => import("../pages/Admin/Roles.vue");
const ActivityLogs = () => import("../pages/Admin/ActivityLogs.vue");
const LoginHistory = () => import("../pages/Admin/LoginHistory.vue");
const Profile = () => import("../pages/Admin/Profile.vue");
const AccessDenied = () => import("../pages/Admin/AccessDenied.vue");
const Products = () => import("../pages/Admin/Products.vue");
const Orders = () => import("../pages/Admin/Orders.vue");
const Customers = () => import("../pages/Admin/Customers.vue");
const CustomOrders = () => import("../pages/Admin/Custom Orders.vue");
const StyleStories = () => import("../pages/Admin/StyleStories.vue");
const ContactMessages = () => import("../pages/Admin/ContactMessages.vue");
import { authorizeRoute } from "../services/auth.js";
import { createCustomerOrdersRoute } from "./customerOrdersRoute.js";
import { PERMISSIONS as P } from "../admin/access.js";

/** Staff route: requires an admin session and (optionally) one permission. */
function adminRoute(path, name, component, permission) {
  return {
    path,
    name,
    component,
    meta: { requiresAdmin: true, permission },
  };
}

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

    /* ADMIN LOGIN & ACCOUNT SETUP (public) */

    {
      path: "/admin",
      name: "AdminLogin",
      component: Admin,
    },
    {
      path: "/admin/setup-account",
      name: "AdminSetupAccount",
      component: SetupAccount,
    },

    /* ADMIN (every route is checked again by the backend on each API call) */

    adminRoute("/admin/dashboard", "AdminDashboard", Overview, P.DASHBOARD_VIEW),
    adminRoute("/admin/products", "AdminProducts", Products, P.PRODUCTS_MANAGE),
    adminRoute("/admin/orders", "AdminOrders", Orders, P.ORDERS_VIEW),
    adminRoute("/admin/custom-orders", "AdminCustomOrders", CustomOrders, P.ORDERS_VIEW),
    adminRoute("/admin/customers", "AdminCustomers", Customers, P.CUSTOMERS_VIEW),
    adminRoute("/admin/contact-messages", "AdminContactMessages", ContactMessages, P.SUPPORT_MANAGE),
    adminRoute("/admin/style-stories", "AdminStyleStories", StyleStories, P.CONTENT_MANAGE),
    adminRoute("/admin/storefront", "AdminStorefront", Storefront, P.CONTENT_MANAGE),
    adminRoute("/admin/team", "AdminTeam", Team, P.TEAM_MANAGE),
    adminRoute("/admin/roles", "AdminRoles", Roles, P.TEAM_MANAGE),
    adminRoute("/admin/activity-logs", "AdminActivityLogs", ActivityLogs, P.AUDIT_VIEW),
    adminRoute("/admin/login-history", "AdminLoginHistory", LoginHistory, P.AUDIT_VIEW),
    adminRoute("/admin/profile", "AdminProfile", Profile, null),
    adminRoute("/admin/forbidden", "AdminForbidden", AccessDenied, null),
    {
      path: "/admin/:pathMatch(.*)*",
      redirect: { name: "AdminDashboard" },
    },
  ],
});

router.beforeEach((to) => authorizeRoute(to));

export default router;
