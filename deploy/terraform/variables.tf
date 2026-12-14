variable "location" {
  type    = string
  default = "westeurope"
}

variable "environment" {
  type    = string
  default = "prod"
}

variable "image_tag" {
  description = "Tag of the receipts-api image in the registry this stack creates."
  type        = string
}

variable "alert_email" {
  type = string
}

variable "anthropic_api_key" {
  description = "Stored in Key Vault; the apps read it through a Key Vault reference."
  type        = string
  sensitive   = true
}

variable "revenuecat_webhook_secret" {
  type      = string
  sensitive = true
}

variable "deployer_ip_cidrs" {
  description = "Public IPs of the machine or CI runner that runs terraform apply (writes Key Vault secrets)."
  type        = list(string)
  default     = []
}

variable "api_min_replicas" {
  type    = number
  default = 1
}

variable "worker_max_replicas" {
  type    = number
  default = 5
}
