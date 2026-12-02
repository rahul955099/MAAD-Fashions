import { authService } from "./auth.js";

export async function getVerifiedAuthOptions(
  context,
  authentication = authService,
) {
  const session = await authentication.restoreSession(context);

  if (session.status === "unavailable") {
    throw new Error(
      "Your session could not be verified. Check your connection and retry.",
    );
  }

  if (
    session.status !== "authenticated" ||
    !authentication.isAuthenticated(context)
  ) {
    throw new Error("Please sign in again to continue.");
  }

  const token = authentication.getToken(context);
  if (!token) {
    throw new Error("Please sign in again to continue.");
  }

  return { auth: { context, token } };
}
