# Vault для ключей ДНК (D78): файловое хранилище, TLS, без веб-интерфейса. Токены и ключи в этом файле не хранятся.
ui = false
disable_mlock = false
default_lease_ttl = "87600h"
max_lease_ttl = "87600h"
api_addr = "https://vault:8200"

storage "file" {
  path = "/vault/file"
}

listener "tcp" {
  address       = "0.0.0.0:8200"
  tls_cert_file = "/vault/tls/vault.pem"
  tls_key_file  = "/vault/tls/vault-key.pem"
}
