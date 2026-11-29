output "vpc_id" {
  description = "VPC id."
  value       = aws_vpc.this.id
}

output "vpc_cidr_block" {
  description = "VPC CIDR block (used for TRUSTED_PROXY_CIDRS and SG rules)."
  value       = aws_vpc.this.cidr_block
}

output "public_subnet_ids" {
  description = "Public subnet ids (ALB, NAT, ECS tasks when egress_mode=public_subnets)."
  value       = aws_subnet.public[*].id
}

output "private_subnet_ids" {
  description = "Private subnet ids (RDS, ECS tasks when egress_mode=nat_gateway)."
  value       = aws_subnet.private[*].id
}

output "app_subnet_ids" {
  description = "Subnets where ECS tasks run, according to egress_mode."
  value       = var.egress_mode == "nat_gateway" ? aws_subnet.private[*].id : aws_subnet.public[*].id
}

output "assign_public_ip" {
  description = "Whether ECS tasks need a public IP (true only for egress_mode=public_subnets)."
  value       = var.egress_mode == "public_subnets"
}
