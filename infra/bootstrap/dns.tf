# Root public hosted zone for root_domain_name (S5: peopleflow.tech).
#
# Long-lived and shared: it lives in bootstrap, not in an environment root, so
# destroying staging never touches it. Each environment owns its own subzone
# (e.g. staging.peopleflow.tech) and delegates it from here with an NS record
# (infra/envs/staging/main.tf); production will later use this zone directly.
#
# After the first apply, set root_zone_name_servers as the domain's name
# servers at the registrar (infra/README.md, "Domain and DNS").

resource "aws_route53_zone" "root" {
  name    = var.root_domain_name
  comment = "PeopleFlow root zone ${var.root_domain_name} (managed by Terraform, infra/bootstrap)"

  # Recreating the zone would change its name servers and break the registrar
  # delegation (and every environment subzone delegation).
  lifecycle {
    prevent_destroy = true
  }
}
