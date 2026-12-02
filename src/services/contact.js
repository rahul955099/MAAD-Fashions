import { api } from "./api.js";

function normalizeContactPayload(form) {
  const name = typeof form?.name === "string" ? form.name.trim() : "";
  const email = typeof form?.email === "string" ? form.email.trim().toLowerCase() : "";
  const message = typeof form?.message === "string" ? form.message.trim() : "";

  if (!name || name.length > 100) {
    throw new Error("Name is required and must be 100 characters or fewer.");
  }
  if (
    !email ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    throw new Error("Enter a valid email address.");
  }
  if (!message || message.length > 5000) {
    throw new Error("Message is required and must be 5000 characters or fewer.");
  }

  return { name, email, message };
}

function validateContactResponse(response) {
  if (
    !response ||
    typeof response !== "object" ||
    !Number.isSafeInteger(response.id) ||
    response.id < 1
  ) {
    throw new TypeError("The contact endpoint did not confirm message receipt.");
  }
  return response;
}

export function createContactService(apiClient = api) {
  let pendingSubmission = null;

  function submit(form) {
    const payload = normalizeContactPayload(form);
    if (pendingSubmission) {
      return pendingSubmission;
    }

    const request = Promise.resolve()
      .then(() => apiClient.post("/contact", payload))
      .then(validateContactResponse);
    const trackedRequest = request.finally(() => {
      if (pendingSubmission === trackedRequest) {
        pendingSubmission = null;
      }
    });
    pendingSubmission = trackedRequest;
    return trackedRequest;
  }

  return { submit };
}

export const contactService = createContactService();
