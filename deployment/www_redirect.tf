# Redirect www.dunningnatural.org to dunningnatural.org, keeping the path and
# query string.
#
# The proxied www DNS record is managed outside Terraform and must stay:
# Cloudflare can only redirect requests that reach it.
#
# A zone has a single ruleset for this phase, so this resource owns every
# Single Redirect in the zone. Add new redirects here, not in the dashboard.
resource "cloudflare_ruleset" "single_redirects" {
  zone_id     = cloudflare_zone.dunningnatural_zone.id
  name        = "default"
  description = "Single Redirects"
  kind        = "zone"
  phase       = "http_request_dynamic_redirect"

  rules = [
    {
      ref         = "redirect_www_to_apex"
      description = "Redirect www to apex"
      expression  = "(http.host eq \"www.dunningnatural.org\")"
      action      = "redirect"
      action_parameters = {
        from_value = {
          status_code           = 301
          preserve_query_string = true
          target_url = {
            expression = "concat(\"https://dunningnatural.org\", http.request.uri.path)"
          }
        }
      }
    }
  ]
}
