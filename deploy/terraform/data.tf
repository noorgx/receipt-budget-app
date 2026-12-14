# ---------- PostgreSQL 17 Flexible Server: private VNet access, zone-redundant HA ----------
resource "random_password" "pg" {
  length  = 32
  special = false
}

resource "azurerm_postgresql_flexible_server" "this" {
  name                          = "psql-${local.name}-${random_string.suffix.result}"
  resource_group_name           = azurerm_resource_group.this.name
  location                      = var.location
  version                       = "17"
  sku_name                      = "GP_Standard_D2ds_v5"
  storage_mb                    = 65536
  storage_tier                  = "P10"
  backup_retention_days         = 14
  geo_redundant_backup_enabled  = false
  delegated_subnet_id           = azurerm_subnet.db.id
  private_dns_zone_id           = azurerm_private_dns_zone.pg.id
  public_network_access_enabled = false
  administrator_login           = "receipts"
  administrator_password        = random_password.pg.result
  zone                          = "1"
  high_availability {
    mode                      = "ZoneRedundant"
    standby_availability_zone = "2"
  }
  tags       = local.tags
  depends_on = [azurerm_private_dns_zone_virtual_network_link.pg]
}

resource "azurerm_postgresql_flexible_server_database" "app" {
  name      = "receipts"
  server_id = azurerm_postgresql_flexible_server.this.id
  charset   = "UTF8"
  collation = "en_US.utf8"
}

resource "azurerm_postgresql_flexible_server_configuration" "tls" {
  name      = "require_secure_transport"
  server_id = azurerm_postgresql_flexible_server.this.id
  value     = "on"
}

# ---------- Redis (queues, rate limits): TLS only, noeviction so queued jobs are never dropped ----------
resource "azurerm_redis_cache" "this" {
  name                          = "redis-${local.name}-${random_string.suffix.result}"
  resource_group_name           = azurerm_resource_group.this.name
  location                      = var.location
  capacity                      = 1
  family                        = "C"
  sku_name                      = "Standard"
  minimum_tls_version           = "1.2"
  non_ssl_port_enabled          = false
  public_network_access_enabled = true # restricted to the apps' outbound IPs by firewall rule below
  redis_configuration {
    maxmemory_policy = "noeviction"
  }
  tags = local.tags
}

resource "azurerm_redis_firewall_rule" "apps" {
  name                = "containerapps"
  redis_cache_name    = azurerm_redis_cache.this.name
  resource_group_name = azurerm_resource_group.this.name
  start_ip            = azurerm_container_app_environment.this.static_ip_address
  end_ip              = azurerm_container_app_environment.this.static_ip_address
}

# ---------- Blob storage for receipt photos: private, no shared keys, 400-day lifecycle ----------
resource "azurerm_storage_account" "photos" {
  name                            = "streceipts${random_string.suffix.result}"
  resource_group_name             = azurerm_resource_group.this.name
  location                        = var.location
  account_tier                    = "Standard"
  account_replication_type        = "ZRS"
  min_tls_version                 = "TLS1_2"
  allow_nested_items_to_be_public = false
  shared_access_key_enabled       = false
  https_traffic_only_enabled      = true
  blob_properties {
    delete_retention_policy {
      days = 14
    }
  }
  # Only the apps subnet (service endpoint) reaches blobs; the container is managed through ARM.
  network_rules {
    default_action             = "Deny"
    bypass                     = ["AzureServices"]
    virtual_network_subnet_ids = [azurerm_subnet.apps.id]
    ip_rules                   = [for c in var.deployer_ip_cidrs : trimsuffix(c, "/32")]
  }
  tags = local.tags
}

resource "azurerm_storage_container" "photos" {
  name                  = "receipts"
  storage_account_id    = azurerm_storage_account.photos.id
  container_access_type = "private"
}

resource "azurerm_storage_management_policy" "photos" {
  storage_account_id = azurerm_storage_account.photos.id
  rule {
    name    = "expire-photos"
    enabled = true
    filters { blob_types = ["blockBlob"] }
    actions {
      base_blob {
        tier_to_cool_after_days_since_modification_greater_than = 30
        delete_after_days_since_modification_greater_than       = 400
      }
    }
  }
}

resource "azurerm_role_assignment" "blob_writer" {
  scope                = azurerm_storage_account.photos.id
  role_definition_name = "Storage Blob Data Contributor"
  principal_id         = azurerm_user_assigned_identity.app.principal_id
}

# ---------- Key Vault (RBAC) ----------
data "azurerm_client_config" "current" {}

resource "azurerm_key_vault" "this" {
  name                       = "kv-receipts-${random_string.suffix.result}"
  resource_group_name        = azurerm_resource_group.this.name
  location                   = var.location
  tenant_id                  = data.azurerm_client_config.current.tenant_id
  sku_name                   = "standard"
  rbac_authorization_enabled = true
  purge_protection_enabled   = true
  soft_delete_retention_days = 30
  network_acls {
    default_action             = "Deny"
    bypass                     = "AzureServices"
    virtual_network_subnet_ids = [azurerm_subnet.apps.id]
    ip_rules                   = var.deployer_ip_cidrs
  }
  tags = local.tags
}

resource "azurerm_role_assignment" "kv_admin_deployer" {
  scope                = azurerm_key_vault.this.id
  role_definition_name = "Key Vault Secrets Officer"
  principal_id         = data.azurerm_client_config.current.object_id
}

resource "azurerm_role_assignment" "kv_reader_app" {
  scope                = azurerm_key_vault.this.id
  role_definition_name = "Key Vault Secrets User"
  principal_id         = azurerm_user_assigned_identity.app.principal_id
}

resource "random_password" "jwt" {
  length  = 48
  special = false
}

locals {
  secrets = {
    "database-url"              = "postgres://receipts:${random_password.pg.result}@${azurerm_postgresql_flexible_server.this.fqdn}:5432/receipts?sslmode=require"
    "redis-url"                 = "rediss://:${azurerm_redis_cache.this.primary_access_key}@${azurerm_redis_cache.this.hostname}:${azurerm_redis_cache.this.ssl_port}"
    "jwt-secret"                = random_password.jwt.result
    "anthropic-api-key"         = var.anthropic_api_key
    "revenuecat-webhook-secret" = var.revenuecat_webhook_secret
  }
}

resource "azurerm_key_vault_secret" "this" {
  for_each     = local.secrets
  name         = each.key
  value        = each.value
  key_vault_id = azurerm_key_vault.this.id
  depends_on   = [azurerm_role_assignment.kv_admin_deployer]
}
