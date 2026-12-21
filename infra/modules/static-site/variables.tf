variable "name" {
  description = "Name prefix of the CloudFront resources (OAC, function, cache and response headers policies), unique in the account."
  type        = string
}

variable "bucket_name" {
  description = "Globally unique name of the private origin bucket."
  type        = string
}

variable "domain_name" {
  description = "Canonical host of the site (first alias), e.g. staging.peopleflow.tech."
  type        = string
}

variable "redirect_aliases" {
  description = "Extra hosts served by the distribution that 301 to https://<domain_name> (e.g. [\"www.staging.peopleflow.tech\"]). The certificate must cover them."
  type        = list(string)
  default     = []
}

variable "certificate_arn" {
  description = "ACM certificate in us-east-1 covering domain_name and every redirect alias."
  type        = string

  validation {
    condition     = can(regex("^arn:aws:acm:us-east-1:[0-9]{12}:certificate/", var.certificate_arn))
    error_message = "certificate_arn must be an ACM certificate in us-east-1 (CloudFront requirement)."
  }
}

variable "price_class" {
  description = "CloudFront price class."
  type        = string
  default     = "PriceClass_100"

  validation {
    condition     = contains(["PriceClass_100", "PriceClass_200", "PriceClass_All"], var.price_class)
    error_message = "price_class must be PriceClass_100, PriceClass_200 or PriceClass_All."
  }
}

variable "html_default_ttl" {
  description = "Edge TTL in seconds for pages and other un-fingerprinted files when the object has no Cache-Control max-age/s-maxage."
  type        = number
  default     = 300
}

variable "html_max_ttl" {
  description = "Upper bound in seconds for the edge TTL of pages (caps the object's s-maxage/max-age)."
  type        = number
  default     = 3600
}

variable "immutable_path_pattern" {
  description = "Path pattern of content-hashed build assets cached for one year (Astro: /_astro/*)."
  type        = string
  default     = "/_astro/*"
}

variable "not_found_page_path" {
  description = "Page served with status 404 for missing objects."
  type        = string
  default     = "/404.html"
}

variable "error_caching_min_ttl" {
  description = "Seconds CloudFront caches a 403/404 answer."
  type        = number
  default     = 60
}

variable "noncurrent_version_expiration_days" {
  description = "Days previous object versions (older builds) are kept in the bucket."
  type        = number
  default     = 30
}

variable "content_security_policy" {
  description = "Content-Security-Policy header value."
  type        = string
}

variable "permissions_policy" {
  description = "Permissions-Policy header value."
  type        = string
  default     = "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()"
}

variable "hsts_max_age_seconds" {
  description = "Strict-Transport-Security max-age."
  type        = number
  default     = 31536000
}

variable "hsts_include_subdomains" {
  description = "Add includeSubDomains to HSTS (covers every host under domain_name; off by default)."
  type        = bool
  default     = false
}
