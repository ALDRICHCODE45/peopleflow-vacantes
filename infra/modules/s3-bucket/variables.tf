variable "name" {
  description = "Globally unique bucket name."
  type        = string
}

variable "noncurrent_version_expiration_days" {
  description = "Days after which noncurrent object versions are deleted."
  type        = number
  default     = 90
}

variable "cors_rules" {
  description = "CORS rules (none by default). Only for buckets written by browsers through presigned URLs."
  type = list(object({
    allowed_origins = list(string)
    allowed_methods = list(string)
    allowed_headers = optional(list(string), [])
    expose_headers  = optional(list(string), [])
    max_age_seconds = optional(number)
  }))
  default = []
}

variable "policy_documents" {
  description = "Extra bucket policy JSON documents merged with the TLS-only deny (none by default). Statement sids must not be DenyInsecureTransport."
  type        = list(string)
  default     = []
}

variable "expiring_prefixes" {
  description = "Key prefixes whose objects (current and noncurrent versions, incomplete multipart uploads) expire after `days` (none by default)."
  type = list(object({
    prefix = string
    days   = number
  }))
  default = []

  validation {
    condition     = alltrue([for p in var.expiring_prefixes : length(p.prefix) > 0 && endswith(p.prefix, "/") && p.days >= 1])
    error_message = "Each expiring prefix must be a non-empty key prefix ending in \"/\" with days >= 1."
  }
}
