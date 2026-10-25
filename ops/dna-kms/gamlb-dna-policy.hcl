# Apply to an application identity, never to an administrator website role.
path "transit/datakey/plaintext/gamlb-dna" {
  capabilities = ["update"]
}
path "transit/decrypt/gamlb-dna" {
  capabilities = ["update"]
}
