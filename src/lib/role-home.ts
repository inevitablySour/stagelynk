/** Where each role lands after signing in. */
export function homeForRole(role: string | undefined | null): string {
  return role === "admin" ? "/admin/disputes" : role === "venue" ? "/venue" : "/creative";
}
