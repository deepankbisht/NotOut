import assert from "node:assert/strict";
import {test} from "node:test";
import {wifiNetwork, wifiLinkLocal} from "../../scripts/wifi.mjs";

test("Bonjour IPv6 connections are limited to the selected Wi-Fi link", () => {
  const interfaces = {
    en0: [{family: "IPv6", address: "2001:db8::3"}, {family: "IPv6", address: "fe80::5"}],
    en1: [{family: "IPv6", address: "2001:db8::4"}],
  };
  const network = wifiLinkLocal("en0", interfaces);
  assert.ok(network);
  assert.equal(network.address, "fe80::5%en0");
  assert.equal(network.accepts("fe80::8%en0"), true);
  assert.equal(network.accepts("fe80::8%en1"), false);
  assert.equal(network.accepts("2001:db8::9"), false);
  assert.equal(network.accepts("192.168.1.10"), false);
  assert.equal(wifiLinkLocal("en1", interfaces), undefined);
});

test("the Wi-Fi preview accepts just the selected interface's subnet, including both halves of a /23", () => {
  const network = wifiNetwork("en0", {
    en0: [{family: "IPv6", cidr: "fe80::1/64"}, {family: "IPv4", cidr: "192.168.1.42/23"}],
    utun0: [{family: "IPv4", cidr: "10.1.1.2/24"}],
  });
  assert.equal(network.address, "192.168.1.42");
  assert.equal(network.accepts("192.168.0.12"), true);
  assert.equal(network.accepts("192.168.1.115"), true);
  assert.equal(network.accepts("192.168.2.1"), false);
  assert.equal(network.accepts("10.1.1.3"), false);
});

test("a missing Wi-Fi address never falls back to another interface or a public listener", () => {
  assert.throws(() => wifiNetwork("en0", {en1: [{family: "IPv4", cidr: "10.1.1.2/24"}]}));
  for (const cidr of [null, "0.0.0.0/0", "127.0.0.1/8", "172.32.1.1/24", "192.168.0.2/8"]) {
    assert.throws(() => wifiNetwork("en0", {en0: [{family: "IPv4", cidr}]}));
  }
});
