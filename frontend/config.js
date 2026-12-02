// Add your Supabase project URL and publishable/anon key. Never expose a service_role key.
window.SNAPCONNECT_CONFIG = {
  SUPABASE_URL: "https://zdxfteockpcafyavlioz.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_ZjgoubfmKE7h85aX6AJ0ug_ukifEqW5",
  API_BASE_URL: window.SNAPCONNECT_API_BASE_URL || (
    ["localhost", "127.0.0.1"].includes(window.location.hostname) && window.location.port === "5500"
      ? "http://127.0.0.1:5000"
      : window.location.origin
  )
};
