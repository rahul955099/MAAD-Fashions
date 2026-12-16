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
import { categoryGuard } from "./categoryGuard.js";
import { createPolicyRoutes, pageTitle, scrollBehavior } from "./siteRoutes.js";

const CategoryUnavailable = () => import("../pages/CategoryUnavailable.vue");
const Search = () => import("../pages/Search.vue");
const ResetPassword = () => import("../pages/ResetPassword.vue");
const SuperAdminClaim = () => import("../pages/SuperAdminClaim.vue");
const NotFound = () => import("../pages/NotFound.vue");
const PolicyPage = () => import("../pages/PolicyPage.vue");

/* PRODUCT */

import ProductDetails from "../components/ProductDetails.vue";

/* ADMIN (loaded on demand so customers never download admin code) */

const SetupAccount = () => import("../pages/Admin/SetupAccount.vue");
const AcceptInvitation = () => import("../pages/Admin/AcceptInvitation.vue");
const SuperAdminSetup = () => import("../pages/Admin/SuperAdminSetup.vue");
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
const Inventory = () => import("../pages/Admin/Inventory.vue");
const Categories = () => import("../pages/Admin/Categories.vue");
const Reports = () => import("../pages/Admin/Reports.vue");
const StoreSettings = () => import("../pages/Admin/StoreSettings.vue");
import { adminEntry, authorizeRoute } from "../services/auth.js";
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
  scrollBehavior,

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
      meta: { categorySlug: "dresses" },
    },

    {
      path: "/sarees",
      name: "Sarees",
      component: Sarees,
      meta: { categorySlug: "sarees" },
    },

    {
      path: "/kids-wear",
      name: "KidsWear",
      component: KidsWear,
      meta: { categorySlug: "kids-wear" },
    },

    {
      path: "/customised-dresses",
      name: "CustomisedDresses",
      component: CustomisedDresses,
      meta: { categorySlug: "customised-dresses" },
    },

    {
      path: "/category-unavailable/:slug",
      name: "CategoryUnavailable",
      component: CategoryUnavailable,
    },

    /* PRODUCT DETAILS */

    {
      path: "/product/:id",
      name: "ProductDetails",
      component: ProductDetails,
    },

    {
      path: "/search",
      name: "Search",
      component: Search,
    },

    {
      path: "/login",
      name: "Login",
      component: Login,
    },

    {
      path: "/reset-password",
      name: "ResetPassword",
      component: ResetPassword,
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
    {
      // The signed-in owner claims Super Admin for this same account, after
      // the backend setup command opened a claim (--claim-existing-account).
      path: "/account/super-admin-claim",
      name: "SuperAdminClaim",
      component: SuperAdminClaim,
      meta: {
        requiresCustomer: true,
      },
    },

    /* POLICIES (shipping, returns, privacy, terms) */

    ...createPolicyRoutes(PolicyPage),

    /* ADMIN ENTRY & ACCOUNT SETUP (public) */

    {
      // Front door of the admin area. There is no separate admin login:
      // signed-in staff go to their first allowed page, everyone else to the
      // shared sign-in page (/login), which routes by the server's role.
      path: "/admin",
      name: "AdminLogin",
      component: Login,
      beforeEnter: (to) => adminEntry(to),
    },
    {
      path: "/admin/setup-account",
      name: "AdminSetupAccount",
      component: SetupAccount,
    },
    {
      // Public: the one-time token is in the #fragment (never sent to servers).
      path: "/admin/accept-invitation",
      name: "AdminAcceptInvitation",
      component: AcceptInvitation,
    },
    {
      // Public: the owner's one-time link from the backend-only setup command.
      // The token is in the #fragment (never sent to servers).
      path: "/admin/super-admin-setup",
      name: "AdminSuperAdminSetup",
      component: SuperAdminSetup,
    },

    /* ADMIN (every route is checked again by the backend on each API call) */

    adminRoute("/admin/dashboard", "AdminDashboard", Overview, P.DASHBOARD_VIEW),
    adminRoute("/admin/products", "AdminProducts", Products, P.PRODUCTS_VIEW),
    adminRoute("/admin/inventory", "AdminInventory", Inventory, P.INVENTORY_MANAGE),
    adminRoute("/admin/categories", "AdminCategories", Categories, P.CATEGORIES_MANAGE),
    adminRoute("/admin/reports", "AdminReports", Reports, P.REPORTS_VIEW),
    adminRoute("/admin/settings", "AdminStoreSettings", StoreSettings, P.SYSTEM_SETTINGS_MANAGE),
    adminRoute("/admin/orders", "AdminOrders", Orders, P.ORDERS_VIEW),
    adminRoute("/admin/custom-orders", "AdminCustomOrders", CustomOrders, P.ORDERS_VIEW),
    adminRoute("/admin/customers", "AdminCustomers", Customers, P.CUSTOMERS_VIEW),
    adminRoute("/admin/contact-messages", "AdminContactMessages", ContactMessages, P.SUPPORT_MANAGE),
    adminRoute("/admin/style-stories", "AdminStyleStories", StyleStories, P.CONTENT_MANAGE),
    adminRoute("/admin/storefront", "AdminStorefront", Storefront, P.CONTENT_MANAGE),
    adminRoute("/admin/team", "AdminTeam", Team, P.ADMIN_MANAGE),
    adminRoute("/admin/roles", "AdminRoles", Roles, P.ADMIN_MANAGE),
    adminRoute("/admin/activity-logs", "AdminActivityLogs", ActivityLogs, P.AUDIT_VIEW),
    adminRoute("/admin/login-history", "AdminLoginHistory", LoginHistory, P.AUDIT_VIEW),
    adminRoute("/admin/profile", "AdminProfile", Profile, null),
    adminRoute("/admin/forbidden", "AdminForbidden", AccessDenied, null),
    {
      path: "/admin/:pathMatch(.*)*",
      redirect: { name: "AdminDashboard" },
    },

    /* Any other address: a real "not found" page instead of a blank one. */
    {
      path: "/:pathMatch(.*)*",
      name: "NotFound",
      component: NotFound,
    },
  ],
});

router.beforeEach(async (to) => {
  const allowed = await authorizeRoute(to);
  if (allowed !== true && allowed !== undefined) return allowed;
  return categoryGuard(to);
});

router.afterEach((to) => {
  if (typeof document !== "undefined") document.title = pageTitle(to);
});

export default router;
