// Customer-facing features that can be switched off while they are not ready.
//
// virtualTryOn: the backend /tryon endpoint answers 503 (TryOnDisabledGuard)
// because no try-on provider is configured. Until one is, the storefront
// hides every try-on entry point instead of sending customers to an error.
export const FEATURES = Object.freeze({
  virtualTryOn: false,
});

export function isFeatureEnabled(name) {
  return FEATURES[name] === true;
}
