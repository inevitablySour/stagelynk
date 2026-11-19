/** Fire-and-forget: asks the server to delete an upload that was replaced before saving. The server refuses if it is still in use. */
export function discardUpload(endpoint: "/api/uploads/profile-image" | "/api/uploads/release-audio", url: string | null | undefined) {
  if (!url) return;
  void fetch(endpoint, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url }) }).catch(() => {});
}
