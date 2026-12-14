# Synthetic portable vault

native-return.kdbx is a public test fixture. Its password is `Ardoisix test 2026`. The web codec created one synthetic note, Lune.md, in Ciel synthétique. The native integration test used that codec to append a marker and wrote the resulting ciphertext through the Rust EncryptedFilePort, with the original file's generation and digest. The browser test verifies the returned file's digest and reopens it via the import UI. The fixture contains no personal data and is distributed under this repository's licence.
