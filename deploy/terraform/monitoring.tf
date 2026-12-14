# SLOs (docs/runbook.md): 99.5% of API requests succeed; p95 under 500 ms (uploads included);
# 95% of receipts extracted within 60 s.
resource "azurerm_monitor_action_group" "ops" {
  name                = "ag-${local.name}"
  resource_group_name = azurerm_resource_group.this.name
  short_name          = "receipts"
  email_receiver {
    name          = "ops"
    email_address = var.alert_email
  }
  tags = local.tags
}

resource "azurerm_monitor_metric_alert" "api_5xx" {
  name                = "api-5xx-${local.name}"
  resource_group_name = azurerm_resource_group.this.name
  scopes              = [azurerm_container_app.api.id]
  description         = "More than 25 server errors in 5 minutes"
  frequency           = "PT1M"
  window_size         = "PT5M"
  severity            = 2
  criteria {
    metric_namespace = "Microsoft.App/containerApps"
    metric_name      = "Requests"
    aggregation      = "Total"
    operator         = "GreaterThan"
    threshold        = 25
    dimension {
      name     = "statusCodeCategory"
      operator = "Include"
      values   = ["5xx"]
    }
  }
  action {
    action_group_id = azurerm_monitor_action_group.ops.id
  }
}

resource "azurerm_monitor_metric_alert" "redis_memory" {
  name                = "redis-memory-${local.name}"
  resource_group_name = azurerm_resource_group.this.name
  scopes              = [azurerm_redis_cache.this.id]
  description         = "noeviction: a full Redis rejects new jobs. Act before 80%."
  frequency           = "PT5M"
  window_size         = "PT15M"
  severity            = 2
  criteria {
    metric_namespace = "Microsoft.Cache/redis"
    metric_name      = "usedmemorypercentage"
    aggregation      = "Maximum"
    operator         = "GreaterThan"
    threshold        = 80
  }
  action {
    action_group_id = azurerm_monitor_action_group.ops.id
  }
}

resource "azurerm_monitor_metric_alert" "db_cpu" {
  name                = "db-cpu-${local.name}"
  resource_group_name = azurerm_resource_group.this.name
  scopes              = [azurerm_postgresql_flexible_server.this.id]
  frequency           = "PT5M"
  window_size         = "PT15M"
  severity            = 3
  criteria {
    metric_namespace = "Microsoft.DBforPostgreSQL/flexibleServers"
    metric_name      = "cpu_percent"
    aggregation      = "Average"
    operator         = "GreaterThan"
    threshold        = 80
  }
  action {
    action_group_id = azurerm_monitor_action_group.ops.id
  }
}

# Dead extractions show up as "extract.failed" log lines with final=true.
resource "azurerm_monitor_scheduled_query_rules_alert_v2" "dead_jobs" {
  name                 = "dead-extractions-${local.name}"
  resource_group_name  = azurerm_resource_group.this.name
  location             = var.location
  scopes               = [azurerm_log_analytics_workspace.this.id]
  evaluation_frequency = "PT15M"
  window_duration      = "PT15M"
  severity             = 2
  description          = "Receipts that ran out of retries (DLQ)."
  criteria {
    query                   = <<-KQL
      ContainerAppConsoleLogs_CL
      | where Log_s has "extract.failed" and Log_s has "\"final\":true"
    KQL
    time_aggregation_method = "Count"
    operator                = "GreaterThan"
    threshold               = 5
  }
  action {
    action_groups = [azurerm_monitor_action_group.ops.id]
  }
}
