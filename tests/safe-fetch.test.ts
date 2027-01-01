import test from "node:test";
import assert from "node:assert/strict";
import { isPrivateIp, safeFetchText } from "@/lib/safe-fetch";

const SPERRET = [
  "10.0.0.1", "127.0.0.1", "0.0.0.0", "169.254.169.254", "172.16.0.1", "172.31.255.255", "192.168.1.1", "100.64.0.1", "224.0.0.1", "255.255.255.255",
  "::", "::1", "fc00::1", "fd12:3456::1", "fe80::1", "fe80::1%eth0", "febf::1", "ff02::1",
  "::ffff:127.0.0.1", "::ffff:7f00:1", "::FFFF:A00:1", "0:0:0:0:0:ffff:c0a8:0101", "::ffff:a9fe:a9fe", "64:ff9b::7f00:1", "2002:7f00:1::",
  "", "ikke en adresse", "1.2.3",
];
const AAPEN = ["8.8.8.8", "172.15.0.1", "172.32.0.1", "192.167.1.1", "100.128.0.1", "2a00:1450:400f:80d::200e", "2606:4700::1111", "::ffff:808:808"];

test("adresser på eget nett slipper ikke gjennom, uansett skrivemåte", () => {
  for (const ip of SPERRET) assert.equal(isPrivateIp(ip), true, ip);
});
test("vanlige adresser på nettet slipper gjennom", () => {
  for (const ip of AAPEN) assert.equal(isPrivateIp(ip), false, ip);
});
test("lenker rett til eget nett hentes ikke", async () => {
  const valg = { maxBytes: 1000, timeoutMs: 2000, userAgent: "test" };
  for (const url of ["http://127.0.0.1:9/", "http://2130706433/", "http://0x7f.1/", "http://[::1]/", "http://[::ffff:127.0.0.1]/", "http://[::ffff:7f00:1]/", "http://localhost:9/", "file:///etc/passwd", "webcal://10.0.0.1/a.ics"])
    await assert.rejects(safeFetchText(url, valg), undefined, url);
});
