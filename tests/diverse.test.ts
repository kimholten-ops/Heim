import test from "node:test";
import assert from "node:assert/strict";
import { isPrivateIp } from "@/lib/safe-fetch";

test("private adresser stoppes, offentlige slipper gjennom", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "0.0.0.0", "::1", "fd12::1", "fe80::1", "::ffff:10.0.0.1"]) {
    assert.equal(isPrivateIp(ip), true, ip);
  }
  for (const ip of ["8.8.8.8", "172.15.0.1", "172.32.0.1", "193.212.1.10", "2a00:1450:400f:80c::200e"]) {
    assert.equal(isPrivateIp(ip), false, ip);
  }
});
