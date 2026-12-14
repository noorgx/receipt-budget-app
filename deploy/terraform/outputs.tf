output "api_url" {
  value = "https://${azurerm_container_app.api.ingress[0].fqdn}"
}

output "registry" {
  value = azurerm_container_registry.this.login_server
}

output "migrate_command" {
  value = "az containerapp job start --name ${azurerm_container_app_job.migrate.name} --resource-group ${azurerm_resource_group.this.name}"
}
