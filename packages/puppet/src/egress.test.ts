import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { trustEgressProxy } from "./egress.ts";

const folder = mkdtempSync(join(tmpdir(), "stunt-double-egress-"));
afterAll(() => {
  rmSync(folder, { recursive: true, force: true });
});

// Made for this test with openssl, which also worked out the fingerprint.
const CERTIFICATE = `-----BEGIN CERTIFICATE-----
MIIBgzCCASmgAwIBAgIUO0YvxMmsSmnE0CfhrEu1DaT5kRQwCgYIKoZIzj0EAwIw
FjEUMBIGA1UEAwwLdGVzdCBlZ3Jlc3MwIBcNMjYxMjMwMDAwMTE0WhgPMjEyNjEy
MDYwMDAxMTRaMBYxFDASBgNVBAMMC3Rlc3QgZWdyZXNzMFkwEwYHKoZIzj0CAQYI
KoZIzj0DAQcDQgAE9jvec9FT+7KItkzIXcy0EX8vCosSRbiyHg5CE0LfY+6bFiwB
/rh//PtaaDPH0DTJUoUD9QVbtmPgd3qH//Z1UaNTMFEwHQYDVR0OBBYEFDThO6Ja
CuPcik9ZeyXF2wWHbaS0MB8GA1UdIwQYMBaAFDThO6JaCuPcik9ZeyXF2wWHbaS0
MA8GA1UdEwEB/wQFMAMBAf8wCgYIKoZIzj0EAwIDSAAwRQIgFB7q1syyggTlSeRW
IJCrxHP2afW6fDMWEk04Dt80GskCIQCO2pawk5cihyXsi+ZwiLBYnXrQg+ZdQqYx
h1bBDSubSw==
-----END CERTIFICATE-----`;
const FINGERPRINT = "LA/sPIgqlNO22Lms8MXwD2W8sKpjA05ScAALdWTpqks=";

test("trusts the one certificate Fly signs this Sprite's traffic with", async () => {
  const file = join(folder, "egress-ca.pem");
  writeFileSync(file, CERTIFICATE);
  expect(await trustEgressProxy(file)).toEqual([
    `--ignore-certificate-errors-spki-list=${FINGERPRINT}`,
  ]);
});

test("trusts nothing extra where there is no such certificate", async () => {
  expect(await trustEgressProxy(join(folder, "missing.pem"))).toEqual([]);
});
