// Written into the page by the production server (see server/index.js), so the
// dashboard can be drawn on the first render instead of after two requests.
type Boot = { user: { id: string; email: string; full_name: string; role: "admin" | "employee" }; tools: unknown[] };

const page = window as Window & { __BOOT__?: Boot };

export const bootData = () => page.__BOOT__;
export const clearBootData = () => delete page.__BOOT__;
