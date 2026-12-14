// SPDX-License-Identifier: AGPL-3.0-or-later
export function vaultUsername({name,credentialId}) {
  return credentialId ? `${name} (${credentialId})` : name
}

// Some extensions rely only on the form. Browsers supporting password
// credentials can also offer the resolved local identity after an import.
export async function offerVaultCredential(descriptor,password) {
  if (descriptor.kind!=='encrypted' || !window.PasswordCredential) return
  try {
    await navigator.credentials.store(new PasswordCredential({id:vaultUsername(descriptor),password}))
  } catch { /* The manager is optional and may decline the offer. */ }
}
