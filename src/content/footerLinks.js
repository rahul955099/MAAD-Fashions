// Links in the global customer footer (components/SiteFooter.vue). Every
// link points at a real route; category links carry their storefront slug
// so categories hidden by an admin are left out.
import { POLICIES } from "./policies.js";

export const FOOTER_LINK_GROUPS = Object.freeze([
  {
    heading: "Shop",
    links: [
      { label: "Dresses", to: "/dresses", categorySlug: "dresses" },
      { label: "Sarees", to: "/sarees", categorySlug: "sarees" },
      { label: "Kids Wear", to: "/kids-wear", categorySlug: "kids-wear" },
      {
        label: "Customised Dresses",
        to: "/customised-dresses",
        categorySlug: "customised-dresses",
      },
    ],
  },
  {
    heading: "MAAD",
    links: [
      { label: "About Us", to: "/about" },
      { label: "Contact Us", to: "/contact" },
      { label: "Style Stories", to: "/#style-stories" },
    ],
  },
  {
    heading: "Help",
    links: POLICIES.map((policy) => ({ label: policy.linkLabel, to: policy.path })),
  },
]);

/** The groups with hidden categories removed (and empty groups dropped). */
export function visibleFooterGroups(isCategoryShown = () => true) {
  return FOOTER_LINK_GROUPS.map((group) => ({
    heading: group.heading,
    links: group.links.filter(
      (link) => !link.categorySlug || isCategoryShown(link.categorySlug),
    ),
  })).filter((group) => group.links.length > 0);
}

/** The customer footer is shown everywhere except staff (/admin) pages. */
export function showsCustomerChrome(path) {
  const value = typeof path === "string" ? path : "";
  return !(value === "/admin" || value.startsWith("/admin/"));
}
