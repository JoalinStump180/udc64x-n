// The source upload included sync.html but did not include the original sync.js.
// Manual site-history import is therefore not implemented in this Supabase package.
document.addEventListener("DOMContentLoaded", () => {
  const meta = document.getElementById("meta");
  const log = document.getElementById("logBtn");
  if (meta) meta.textContent = "Manual import is unavailable: the original sync.js was not included in the uploaded project files.";
  if (log) log.disabled = true;
});
