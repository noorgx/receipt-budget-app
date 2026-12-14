resource "azurerm_container_registry" "this" {
  name                = "crreceipts${random_string.suffix.result}"
  resource_group_name = azurerm_resource_group.this.name
  location            = var.location
  sku                 = "Standard"
  admin_enabled       = false
  tags                = local.tags
}

resource "azurerm_role_assignment" "acr_pull" {
  scope                = azurerm_container_registry.this.id
  role_definition_name = "AcrPull"
  principal_id         = azurerm_user_assigned_identity.app.principal_id
}

resource "azurerm_container_app_environment" "this" {
  name                       = "cae-${local.name}"
  resource_group_name        = azurerm_resource_group.this.name
  location                   = var.location
  log_analytics_workspace_id = azurerm_log_analytics_workspace.this.id
  infrastructure_subnet_id   = azurerm_subnet.apps.id
  zone_redundancy_enabled    = true
  workload_profile {
    name                  = "Consumption"
    workload_profile_type = "Consumption"
  }
  tags = local.tags
}

locals {
  image = "${azurerm_container_registry.this.login_server}/receipts-api:${var.image_tag}"
  kv_secrets = {
    "database-url"              = "DATABASE_URL"
    "redis-url"                 = "REDIS_URL"
    "jwt-secret"                = "JWT_SECRET"
    "anthropic-api-key"         = "ANTHROPIC_API_KEY"
    "revenuecat-webhook-secret" = "REVENUECAT_WEBHOOK_SECRET"
  }
  plain_env = {
    NODE_ENV                              = "production"
    EXTRACTOR                             = "claude"
    ANTHROPIC_MODEL                       = "claude-opus-5-5"
    BLOB_DRIVER                           = "azure"
    AZURE_STORAGE_ACCOUNT_URL             = azurerm_storage_account.photos.primary_blob_endpoint
    AZURE_CLIENT_ID                       = azurerm_user_assigned_identity.app.client_id
    BLOB_CONTAINER                        = azurerm_storage_container.photos.name
    APPLICATIONINSIGHTS_CONNECTION_STRING = azurerm_application_insights.this.connection_string
  }
}

# ---------- API: public HTTPS ingress, scales on concurrent requests ----------
resource "azurerm_container_app" "api" {
  name                         = "ca-${local.name}-api"
  resource_group_name          = azurerm_resource_group.this.name
  container_app_environment_id = azurerm_container_app_environment.this.id
  revision_mode                = "Single"
  workload_profile_name        = "Consumption"
  tags                         = local.tags

  identity {
    type         = "UserAssigned"
    identity_ids = [azurerm_user_assigned_identity.app.id]
  }

  registry {
    server   = azurerm_container_registry.this.login_server
    identity = azurerm_user_assigned_identity.app.id
  }

  dynamic "secret" {
    for_each = local.kv_secrets
    content {
      name                = secret.key
      key_vault_secret_id = azurerm_key_vault_secret.this[secret.key].versionless_id
      identity            = azurerm_user_assigned_identity.app.id
    }
  }

  ingress {
    external_enabled = true
    target_port      = 3000
    transport        = "http"
    traffic_weight {
      latest_revision = true
      percentage      = 100
    }
  }

  template {
    min_replicas = var.api_min_replicas
    max_replicas = 10

    http_scale_rule {
      name                = "concurrency"
      concurrent_requests = "50"
    }

    container {
      name   = "api"
      image  = local.image
      cpu    = 0.5
      memory = "1Gi"

      dynamic "env" {
        for_each = local.plain_env
        content {
          name  = env.key
          value = env.value
        }
      }
      dynamic "env" {
        for_each = local.kv_secrets
        content {
          name        = env.value
          secret_name = env.key
        }
      }

      liveness_probe {
        transport = "HTTP"
        port      = 3000
        path      = "/healthz"
      }
      readiness_probe {
        transport = "HTTP"
        port      = 3000
        path      = "/readyz"
      }
    }
  }

  depends_on = [azurerm_role_assignment.acr_pull, azurerm_role_assignment.kv_reader_app]
}

# ---------- Worker: no ingress, KEDA scales on queue length (0 to N) ----------
resource "azurerm_container_app" "worker" {
  name                         = "ca-${local.name}-worker"
  resource_group_name          = azurerm_resource_group.this.name
  container_app_environment_id = azurerm_container_app_environment.this.id
  revision_mode                = "Single"
  workload_profile_name        = "Consumption"
  tags                         = local.tags

  identity {
    type         = "UserAssigned"
    identity_ids = [azurerm_user_assigned_identity.app.id]
  }

  registry {
    server   = azurerm_container_registry.this.login_server
    identity = azurerm_user_assigned_identity.app.id
  }

  dynamic "secret" {
    for_each = local.kv_secrets
    content {
      name                = secret.key
      key_vault_secret_id = azurerm_key_vault_secret.this[secret.key].versionless_id
      identity            = azurerm_user_assigned_identity.app.id
    }
  }

  secret {
    name                = "redis-password"
    key_vault_secret_id = azurerm_key_vault_secret.redis_password.versionless_id
    identity            = azurerm_user_assigned_identity.app.id
  }

  template {
    min_replicas = 0
    max_replicas = var.worker_max_replicas

    # BullMQ keeps waiting jobs in the list bull:extract:wait.
    custom_scale_rule {
      name             = "extract-queue"
      custom_rule_type = "redis"
      metadata = {
        address    = "${azurerm_redis_cache.this.hostname}:${azurerm_redis_cache.this.ssl_port}"
        listName   = "bull:extract:wait"
        listLength = "20"
        enableTLS  = "true"
      }
      authentication {
        secret_name       = "redis-password"
        trigger_parameter = "password"
      }
    }

    container {
      name    = "worker"
      image   = local.image
      command = ["node", "--enable-source-maps", "dist/worker.js"]
      cpu     = 0.5
      memory  = "1Gi"

      dynamic "env" {
        for_each = merge(local.plain_env, { EXTRACTION_CONCURRENCY = "4", EXTRACTION_RATE_PER_MINUTE = "120" })
        content {
          name  = env.key
          value = env.value
        }
      }
      dynamic "env" {
        for_each = local.kv_secrets
        content {
          name        = env.value
          secret_name = env.key
        }
      }
    }
  }

  depends_on = [azurerm_role_assignment.acr_pull, azurerm_role_assignment.kv_reader_app]
}

resource "azurerm_key_vault_secret" "redis_password" {
  name         = "redis-password"
  value        = azurerm_redis_cache.this.primary_access_key
  key_vault_id = azurerm_key_vault.this.id
  depends_on   = [azurerm_role_assignment.kv_admin_deployer]
}

# ---------- Migrations: a manual job, run before switching traffic ----------
resource "azurerm_container_app_job" "migrate" {
  name                         = "caj-${local.name}-migrate"
  resource_group_name          = azurerm_resource_group.this.name
  location                     = var.location
  container_app_environment_id = azurerm_container_app_environment.this.id
  replica_timeout_in_seconds   = 600
  replica_retry_limit          = 1
  workload_profile_name        = "Consumption"
  tags                         = local.tags

  manual_trigger_config {
    parallelism              = 1
    replica_completion_count = 1
  }

  identity {
    type         = "UserAssigned"
    identity_ids = [azurerm_user_assigned_identity.app.id]
  }

  registry {
    server   = azurerm_container_registry.this.login_server
    identity = azurerm_user_assigned_identity.app.id
  }

  secret {
    name                = "database-url"
    key_vault_secret_id = azurerm_key_vault_secret.this["database-url"].versionless_id
    identity            = azurerm_user_assigned_identity.app.id
  }

  template {
    container {
      name    = "migrate"
      image   = local.image
      command = ["node", "dist/migrate.js"]
      cpu     = 0.25
      memory  = "0.5Gi"
      env {
        name        = "DATABASE_URL"
        secret_name = "database-url"
      }
      env {
        name  = "MIGRATIONS_DIR"
        value = "./drizzle"
      }
    }
  }
}
