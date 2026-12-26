const BASE = "/api";

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

async function request(path: string, options: RequestInit = {}) {
  const res = await fetch(`${BASE}${path}`, {
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || `Request failed (${res.status})`, res.status);
  return data;
}

export const api = {
  login: (email: string, password: string) =>
    request("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) }),
  logout: () => request("/auth/logout", { method: "POST" }),
  me: () => request("/me"),
  checkSession: () => request("/session"),

  myTools: () => request("/tools"),
  launch: (toolAccountId: string) => request(`/tools/${toolAccountId}/launch`, { method: "POST" }),

  listUsers: () => request("/admin/users"),
  createUser: (body: unknown) => request("/admin/users", { method: "POST", body: JSON.stringify(body) }),
  updateUser: (id: string, body: unknown) => request(`/admin/users/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteUser: (id: string) => request(`/admin/users/${id}`, { method: "DELETE" }),

  listTools: () => request("/admin/tools"),
  createTool: (body: unknown) => request("/admin/tools", { method: "POST", body: JSON.stringify(body) }),
  updateTool: (id: string, body: unknown) => request(`/admin/tools/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteTool: (id: string) => request(`/admin/tools/${id}`, { method: "DELETE" }),

  listToolAccounts: () => request("/admin/tool-accounts"),
  createToolAccount: (body: unknown) => request("/admin/tool-accounts", { method: "POST", body: JSON.stringify(body) }),
  updateToolAccount: (id: string, body: unknown) => request(`/admin/tool-accounts/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteToolAccount: (id: string) => request(`/admin/tool-accounts/${id}`, { method: "DELETE" }),

  listAccess: () => request("/admin/access"),
  grantAccess: (body: unknown) => request("/admin/access", { method: "POST", body: JSON.stringify(body) }),
  updateAccess: (id: string, body: unknown) => request(`/admin/access/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  revokeAccess: (id: string) => request(`/admin/access/${id}`, { method: "DELETE" }),

  contacts: () => request("/contacts"),
  saveContacts: (body: unknown) => request("/admin/contacts", { method: "PUT", body: JSON.stringify(body) }),

  listLogs: () => request("/admin/logs"),
};
