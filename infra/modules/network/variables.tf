variable "name" {
  description = "Name prefix for network resources, e.g. peopleflow-staging."
  type        = string
}

variable "cidr_block" {
  description = "VPC CIDR block (a /16 is expected; subnets are /24)."
  type        = string
}

variable "availability_zones" {
  description = "Availability zones to spread subnets across (two for staging)."
  type        = list(string)

  validation {
    condition     = length(var.availability_zones) >= 2
    error_message = "At least two availability zones are required (ALB and RDS subnet groups need two)."
  }
}

variable "egress_mode" {
  description = "How ECS tasks reach the internet: public_subnets (Option B) or nat_gateway (Option A)."
  type        = string

  validation {
    condition     = contains(["public_subnets", "nat_gateway"], var.egress_mode)
    error_message = "egress_mode must be public_subnets or nat_gateway."
  }
}
