import { api } from "./api.js";

function validateActiveStall(stall) {
  if (stall === null) {
    return null;
  }

  if (
    !stall ||
    typeof stall !== "object" ||
    Array.isArray(stall) ||
    !Number.isSafeInteger(stall.id) ||
    stall.id < 1 ||
    typeof stall.date !== "string" ||
    typeof stall.fullDate !== "string" ||
    typeof stall.time !== "string" ||
    typeof stall.location !== "string" ||
    typeof stall.isActive !== "boolean"
  ) {
    throw new TypeError("The active stall endpoint returned an invalid stall.");
  }

  return stall.isActive ? stall : null;
}

export function createStallsService({ apiClient = api } = {}) {
  return {
    async getActiveStall() {
      return validateActiveStall(await apiClient.get("/stalls/active"));
    },
  };
}

export const stallsService = createStallsService();
